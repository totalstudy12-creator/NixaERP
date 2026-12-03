<?php

namespace App\Services;

class PermissionCanonicalizer
{
    /**
     * Complete canonical catalog of permissions grouped by module.
     * Each entry specifies the canonical machine key, display label, module group, and description.
     */
    public const CATALOG = [
        // ==========================================
        // 1. NIXA WMS — WAREHOUSE MANAGEMENT SYSTEM
        // ==========================================
        'wms.dashboard.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View WMS Dashboard',
            'description' => 'Access real-time warehouse metrics, stock value, and turnover analytics',
        ],
        'wms.settings.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View WMS Settings',
            'description' => 'View warehouse configuration, reorder rules, and operational thresholds',
        ],
        'wms.settings.update' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Update WMS Settings',
            'description' => 'Modify warehouse parameters, numbering sequences, and notification rules',
        ],
        'wms.warehouses.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View Warehouses',
            'description' => 'List and inspect warehouse facilities within authorized company scope',
        ],
        'wms.warehouses.create' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Create Warehouse',
            'description' => 'Provision new warehouse facilities, branch bindings, and storage areas',
        ],
        'wms.warehouses.update' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Update Warehouse',
            'description' => 'Modify warehouse facility details, codes, contact points, and active flags',
        ],
        'wms.warehouses.archive' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Archive / Delete Warehouse',
            'description' => 'Archive or remove warehouse facilities with zero active stock',
        ],
        'wms.warehouses.assign_users' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Assign Warehouse Users',
            'description' => 'Authorize staff members to specific warehouses and restrict operation scopes',
        ],
        'wms.locations.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View Warehouse Locations',
            'description' => 'Inspect racks, shelves, bins, and storage zones within warehouses',
        ],
        'wms.locations.manage' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Manage Warehouse Locations',
            'description' => 'Create, edit, and deactivate racks, shelves, and bin identifiers',
        ],
        'wms.inventory.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View Inventory & Stock Levels',
            'description' => 'View current physical, reserved, and available stock across warehouses',
        ],
        'wms.inventory.view_cost' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View Inventory Valuation & Costs',
            'description' => 'Inspect average cost, purchase valuation, and monetary asset values',
        ],
        'wms.stock.receive' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Receive Stock (Stock IN)',
            'description' => 'Record inward stock from supplier purchases, returns, or opening balances',
        ],
        'wms.stock.issue' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Issue Stock (Stock OUT)',
            'description' => 'Record outward stock for customer shipments, internal consumption, or scrap',
        ],
        'wms.stock.transfer.create' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Create Stock Transfer',
            'description' => 'Initiate inter-warehouse inventory movement orders between facilities',
        ],
        'wms.stock.transfer.approve' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Approve Stock Transfer',
            'description' => 'Authorize pending transfer requests before physical dispatch',
        ],
        'wms.stock.transfer.dispatch' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Dispatch Stock Transfer',
            'description' => 'Mark transfer order as in-transit and deduct from source warehouse',
        ],
        'wms.stock.transfer.receive' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Receive Stock Transfer',
            'description' => 'Confirm receipt of in-transit goods into destination warehouse',
        ],
        'wms.stock.adjustment.create' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Create Stock Adjustment',
            'description' => 'Submit quantity corrections for damages, expiry, or audit discrepancies',
        ],
        'wms.stock.adjustment.approve' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Approve Stock Adjustment',
            'description' => 'Authorize inventory adjustments and write adjustments to the general ledger',
        ],
        'wms.stock.count.create' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Create Physical Stock Count',
            'description' => 'Initiate cycle count sheets and physical stock audits for a facility',
        ],
        'wms.stock.count.submit' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Submit Physical Count Results',
            'description' => 'Record counted quantities and calculate system variance discrepancies',
        ],
        'wms.stock.count.approve' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Approve & Reconcile Count',
            'description' => 'Apply reconciliation entries to align system balances with physical counts',
        ],
        'wms.stock.history.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View Stock Movement Ledger',
            'description' => 'Inspect immutable audit ledger of every IN, OUT, transfer, and adjustment',
        ],
        'wms.reports.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View WMS Reports',
            'description' => 'Access stock aging, turnover, warehouse utilization, and movement summaries',
        ],
        'wms.reports.export' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Export WMS Reports & Lists',
            'description' => 'Download warehouse stock sheets and audit ledgers in CSV/Excel formats',
        ],
        'wms.documents.download' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Download Transfer & Count Slips',
            'description' => 'Download printable dispatch notes, goods receipt notes, and count tally sheets',
        ],
        'wms.inventory.import' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Import Inventory Data',
            'description' => 'Upload bulk product stock balances and opening inventory spreadsheets',
        ],
        'wms.audit.view' => [
            'group'       => 'Nixa WMS',
            'label'       => 'View WMS Audit Trail',
            'description' => 'Inspect chronological log of warehouse configuration and stock transactions',
        ],
        'wms.audit.export' => [
            'group'       => 'Nixa WMS',
            'label'       => 'Export WMS Audit Logs',
            'description' => 'Export warehouse security and transaction audit trails for external compliance',
        ],

        // ==========================================
        // 2. CORE ADMINISTRATION & ACCESS CONTROL
        // ==========================================
        'users.view' => [
            'group'       => 'User Administration',
            'label'       => 'View Users',
            'description' => 'List and view user profiles within company scope',
        ],
        'users.create' => [
            'group'       => 'User Administration',
            'label'       => 'Create Users',
            'description' => 'Provision new staff accounts and set credentials',
        ],
        'users.update' => [
            'group'       => 'User Administration',
            'label'       => 'Update Users',
            'description' => 'Edit user profiles, contacts, and account statuses',
        ],
        'users.delete' => [
            'group'       => 'User Administration',
            'label'       => 'Delete / Deactivate Users',
            'description' => 'Deactivate or delete user accounts',
        ],
        'users.assign_roles' => [
            'group'       => 'User Administration',
            'label'       => 'Assign User Roles',
            'description' => 'Assign or revoke security roles on user accounts',
        ],
        'users.password.reset' => [
            'group'       => 'User Administration',
            'label'       => 'Reset User Password',
            'description' => 'Initiate administrative password resets or issue temporary credentials',
        ],
        'users.password.manage' => [
            'group'       => 'User Administration',
            'label'       => 'Manage User Password Policy',
            'description' => 'Force password changes and manage account credential policies',
        ],
        'users.password.audit' => [
            'group'       => 'User Administration',
            'label'       => 'View Password Audit Logs',
            'description' => 'Inspect password change and reset audit event history',
        ],
        'roles.view' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'View Roles',
            'description' => 'List security roles and assigned permission catalogs',
        ],
        'roles.create' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Create Roles',
            'description' => 'Create new security roles for staff departments',
        ],
        'roles.update' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Update Roles',
            'description' => 'Modify role descriptions and group categorizations',
        ],
        'roles.delete' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Delete Roles',
            'description' => 'Delete custom security roles',
        ],
        'roles.assign_permissions' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Assign Role Permissions',
            'description' => 'Grant or revoke permissions on security roles',
        ],
        'permissions.view' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'View Permissions',
            'description' => 'Browse the canonical permission catalog',
        ],
        'permissions.create' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Create Permissions',
            'description' => 'Create new permission catalog definitions',
        ],
        'permissions.update' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Update Permissions',
            'description' => 'Modify permission metadata and grouping',
        ],
        'permissions.delete' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Delete Permissions',
            'description' => 'Remove or deprecate custom permissions',
        ],
        'permissions.manage' => [
            'group'       => 'Roles & Permissions',
            'label'       => 'Manage Permissions',
            'description' => 'Full administrative control over permissions',
        ],
        'profile.view' => [
            'group'       => 'Profile',
            'label'       => 'View Own Profile',
            'description' => 'View personal profile and account settings',
        ],
        'profile.update' => [
            'group'       => 'Profile',
            'label'       => 'Update Own Profile',
            'description' => 'Edit personal contact info and preferences',
        ],
        'profile.change_password' => [
            'group'       => 'Profile',
            'label'       => 'Change Password',
            'description' => 'Update personal authentication password and 2FA',
        ],
        'settings.view' => [
            'group'       => 'Settings',
            'label'       => 'View System Settings',
            'description' => 'Inspect application configuration and third-party keys',
        ],
        'settings.update' => [
            'group'       => 'Settings',
            'label'       => 'Update System Settings',
            'description' => 'Modify system preferences, tax defaults, and branding',
        ],
        'audit_logs.view' => [
            'group'       => 'Audit Logs',
            'label'       => 'View Audit Logs',
            'description' => 'Inspect immutable audit logs across operations',
        ],
        'audit_logs.export' => [
            'group'       => 'Audit Logs',
            'label'       => 'Export Audit Logs',
            'description' => 'Export system audit trails to CSV or Excel',
        ],
        'system.monitoring.view' => [
            'group'       => 'System Monitoring',
            'label'       => 'View System Monitoring',
            'description' => 'Inspect live system health, API telemetry, database performance, and error logs',
        ],
        'system.audit.view' => [
            'group'       => 'System Monitoring',
            'label'       => 'View Audit Trail',
            'description' => 'Inspect business and security activity audit logs across all modules',
        ],
        'system.audit.export' => [
            'group'       => 'System Monitoring',
            'label'       => 'Export Audit Trail',
            'description' => 'Export activity audit trails and security logs to CSV',
        ],
        'system.monitoring.manage' => [
            'group'       => 'System Monitoring',
            'label'       => 'Manage System Monitoring',
            'description' => 'Acknowledge or resolve application errors and manage telemetry retention',
        ],
        'system.scheduled_jobs.view' => [
            'group'       => 'Scheduled Jobs',
            'label'       => 'View Scheduled Jobs',
            'description' => 'Inspect Laravel scheduler tasks, cron heartbeat, and queued background processes',
        ],
        'system.scheduled_jobs.manage' => [
            'group'       => 'Scheduled Jobs',
            'label'       => 'Manage Scheduled Tasks',
            'description' => 'Enable or disable scheduled task triggers and configure automation settings',
        ],
        'system.scheduled_jobs.execute' => [
            'group'       => 'Scheduled Jobs',
            'label'       => 'Execute Scheduled Jobs',
            'description' => 'Manually execute approved scheduled commands and background maintenance tasks',
        ],
        'system.scheduled_jobs.retry' => [
            'group'       => 'Scheduled Jobs',
            'label'       => 'Retry Queue Jobs',
            'description' => 'Retry, delete, or flush failed queue jobs in background workers',
        ],
        'system.scheduled_jobs.history' => [
            'group'       => 'Scheduled Jobs',
            'label'       => 'View Job Execution History',
            'description' => 'Inspect execution logs, duration, status, and telemetry of scheduled jobs',
        ],

        // ==========================================
        // 2a. BACKUP & DISASTER RECOVERY
        // ==========================================
        'system.backups.view' => [
            'group'       => 'Backup and Disaster Recovery',
            'label'       => 'View Backup Center',
            'description' => 'Inspect automated backup statuses, schedules, Google Drive storage quotas, and run history',
        ],
        'system.backups.create' => [
            'group'       => 'Backup and Disaster Recovery',
            'label'       => 'Execute Backups',
            'description' => 'Trigger manual or on-demand encrypted database and files backups to Google Drive',
        ],
        'system.backups.restore' => [
            'group'       => 'Backup and Disaster Recovery',
            'label'       => 'Restore Backups',
            'description' => 'Execute disaster recovery database and asset restoration workflows',
        ],
        'system.backups.delete' => [
            'group'       => 'Backup and Disaster Recovery',
            'label'       => 'Prune and Delete Backups',
            'description' => 'Delete remote backup artifacts or trigger retention pruning policies',
        ],
        'system.backups.settings' => [
            'group'       => 'Backup and Disaster Recovery',
            'label'       => 'Manage Backup Settings',
            'description' => 'Configure Google Drive OAuth integration, retention rules, and alerts',
        ],

        // ==========================================
        // 2a-bis. SYSTEM MAINTENANCE MODE
        // ==========================================
        'system.maintenance.view' => [
            'group'       => 'System Maintenance',
            'label'       => 'View Maintenance Configuration',
            'description' => 'View current maintenance mode status, schedules, and configuration',
        ],
        'system.maintenance.manage' => [
            'group'       => 'System Maintenance',
            'label'       => 'Manage Maintenance Settings',
            'description' => 'Modify maintenance mode settings, branding, and support contact options',
        ],
        'system.maintenance.enable' => [
            'group'       => 'System Maintenance',
            'label'       => 'Enable Maintenance Mode',
            'description' => 'Activate full or read-only maintenance mode immediately',
        ],
        'system.maintenance.disable' => [
            'group'       => 'System Maintenance',
            'label'       => 'Disable Maintenance Mode',
            'description' => 'Deactivate maintenance mode and restore normal ERP operation',
        ],
        'system.maintenance.schedule' => [
            'group'       => 'System Maintenance',
            'label'       => 'Schedule Maintenance Windows',
            'description' => 'Create, update, reschedule, and cancel planned maintenance windows',
        ],
        'system.maintenance.manage_message' => [
            'group'       => 'System Maintenance',
            'label'       => 'Manage Maintenance Message & Branding',
            'description' => 'Edit maintenance titles, public notices, logos, and contact details',
        ],
        'system.maintenance.view_history' => [
            'group'       => 'System Maintenance',
            'label'       => 'View Maintenance Audit History',
            'description' => 'Inspect maintenance activation, schedule, and bypass audit logs',
        ],
        'system.maintenance.bypass' => [
            'group'       => 'System Maintenance',
            'label'       => 'Bypass Maintenance Mode',
            'description' => 'Access ERP modules and perform authorized operations during maintenance mode',
        ],

        // ==========================================
        // 2b. SECURITY FIREWALL & ACCESS CONTROL
        // ==========================================
        'security.view' => [
            'group'       => 'Security & Firewall',
            'label'       => 'View Security Center',
            'description' => 'Access the security dashboard, active sessions, and firewall rules',
        ],
        'security.firewall.manage' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Manage IP Firewall Rules',
            'description' => 'Create, modify, block, and allowlist IP addresses and CIDR subnets',
        ],
        'security.sessions.manage' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Manage User Sessions',
            'description' => 'Inspect and terminate active device sessions across the enterprise',
        ],
        'security.block_ip' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Block IP Addresses',
            'description' => 'Manually block IPv4, IPv6, and CIDR ranges on the firewall',
        ],
        'security.unblock_ip' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Unblock IP Addresses',
            'description' => 'Unblock IP addresses and execute emergency IP unblock actions',
        ],
        'security.manage_whitelist' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Manage IP Whitelist',
            'description' => 'Add and remove trusted administrator/office IPs in the firewall allowlist',
        ],
        'security.manage_rate_limits' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Manage Rate Limits',
            'description' => 'Configure per-endpoint, per-IP, and per-user rate limit thresholds and windows',
        ],
        'security.manage_settings' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Manage Global Firewall Settings',
            'description' => 'Toggle firewall enforcement, auto-blocking, trusted proxies, and threat thresholds',
        ],
        'security.view_audit_logs' => [
            'group'       => 'Security & Firewall',
            'label'       => 'View Firewall Audit Logs',
            'description' => 'Inspect security firewall events, rate-limit violations, and IP activity history',
        ],
        'security.export_reports' => [
            'group'       => 'Security & Firewall',
            'label'       => 'Export Security Reports',
            'description' => 'Export firewall rules and security event audit reports',
        ],

        // ==========================================
        // 2c. PRODUCTION DIAGNOSTICS & DEBUG MODE
        // ==========================================
        'debug.view' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'View Diagnostics Status',
            'description' => 'View Production Diagnostics Mode status and environment health summary',
        ],
        'debug.enable' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'Enable Production Diagnostics',
            'description' => 'Activate Production Diagnostics Mode permanently or temporarily',
        ],
        'debug.disable' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'Disable Production Diagnostics',
            'description' => 'Deactivate Production Diagnostics Mode immediately',
        ],
        'debug.manage_settings' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'Manage Diagnostics Settings',
            'description' => 'Configure slow request/query thresholds, retention, and capture toggles',
        ],
        'debug.view_errors' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'View Diagnostic Events',
            'description' => 'Browse and filter diagnostic errors, slow requests, and frontend reports',
        ],
        'debug.view_details' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'View Diagnostic Trace Details',
            'description' => 'Inspect sanitized diagnostic stack traces and incident context',
        ],
        'debug.export_logs' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'Export Diagnostic Reports',
            'description' => 'Export sanitized diagnostic incident reports as CSV',
        ],
        'debug.resolve_incidents' => [
            'group'       => 'Production Diagnostics',
            'label'       => 'Resolve & Reopen Diagnostic Incidents',
            'description' => 'Mark diagnostic events as reviewed, resolved, or reopened with notes',
        ],
        'users.ban' => [
            'group'       => 'User Administration',
            'label'       => 'Ban / Suspend Users',
            'description' => 'Apply temporary suspensions or permanent bans to user accounts',
        ],
        'users.unban' => [
            'group'       => 'User Administration',
            'label'       => 'Unban / Reactivate Users',
            'description' => 'Restore banned user accounts and reset lockout restrictions',
        ],
        'customers.360.view' => [
            'group'       => 'Customers & CRM',
            'label'       => 'View Customer 360 Workspace',
            'description' => 'Inspect complete 360 customer profile, aging, and transaction history',
        ],
        'apps.view' => [
            'group'       => 'App Ecosystem',
            'label'       => 'View App Launcher',
            'description' => 'View available connected business applications and versions',
        ],
        'apps.manage' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Manage App Registry',
            'description' => 'Configure connected applications, release updates, and API keys',
        ],
        'erp.access' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Access Nixa ERP',
            'description' => 'Access core enterprise ERP modules and workspaces',
        ],
        'wms.access' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Access Nixa WMS',
            'description' => 'Access warehouse management system modules and scanner views',
        ],
        'billing.access' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Access Nixa Billing',
            'description' => 'Access fast billing POS and thermal printing terminals',
        ],
        'hr.access' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Access Nixa HR',
            'description' => 'Access human resources directory, shifts, and payroll system',
        ],
        'crm.access' => [
            'group'       => 'App Ecosystem',
            'label'       => 'Access Nixa CRM',
            'description' => 'Access CRM pipeline, opportunities, and lead conversion workflows',
        ],

        // ==========================================
        // 3. COMPANIES & BRANCHES
        // ==========================================
        'companies.view' => [
            'group'       => 'Companies',
            'label'       => 'View Companies',
            'description' => 'View company profiles and legal entity records',
        ],
        'companies.create' => [
            'group'       => 'Companies',
            'label'       => 'Create Companies',
            'description' => 'Register new company entities in the ERP',
        ],
        'companies.update' => [
            'group'       => 'Companies',
            'label'       => 'Update Companies',
            'description' => 'Edit company tax IDs, addresses, and details',
        ],
        'companies.delete' => [
            'group'       => 'Companies',
            'label'       => 'Delete Companies',
            'description' => 'Remove or deactivate company entities',
        ],
        'branches.view' => [
            'group'       => 'Branches',
            'label'       => 'View Branches',
            'description' => 'View organizational branch offices',
        ],
        'branches.create' => [
            'group'       => 'Branches',
            'label'       => 'Create Branches',
            'description' => 'Register new branch locations under a company',
        ],
        'branches.update' => [
            'group'       => 'Branches',
            'label'       => 'Update Branches',
            'description' => 'Edit branch contacts and operational details',
        ],
        'branches.delete' => [
            'group'       => 'Branches',
            'label'       => 'Delete Branches',
            'description' => 'Remove or archive branch records',
        ],

        // ==========================================
        // 4. PRODUCTS & CATALOG
        // ==========================================
        'products.view' => [
            'group'       => 'Products',
            'label'       => 'View Products',
            'description' => 'Browse product master catalog, prices, and SKUs',
        ],
        'products.create' => [
            'group'       => 'Products',
            'label'       => 'Create Products',
            'description' => 'Add new products, categories, and barcodes',
        ],
        'products.update' => [
            'group'       => 'Products',
            'label'       => 'Update Products',
            'description' => 'Edit product details, tax rates, and prices',
        ],
        'products.delete' => [
            'group'       => 'Products',
            'label'       => 'Delete Products',
            'description' => 'Archive or remove products from the catalog',
        ],
        'products.export' => [
            'group'       => 'Products',
            'label'       => 'Export Products',
            'description' => 'Download product master catalog spreadsheets',
        ],
        'products.import' => [
            'group'       => 'Products',
            'label'       => 'Import Products',
            'description' => 'Bulk import product catalogs from Excel/CSV',
        ],
        'products.purchase_price.view' => [
            'group'       => 'Products',
            'label'       => 'View Purchase / Cost Price',
            'description' => 'Inspect product purchase costs, valuation, and margin calculations',
        ],
        'products.purchase_price.edit' => [
            'group'       => 'Products',
            'label'       => 'Edit Purchase / Cost Price',
            'description' => 'Modify purchase rates and cost prices on products',
        ],

        // ==========================================
        // 5. CUSTOMERS & CRM
        // ==========================================
        'customers.view' => [
            'group'       => 'Customers',
            'label'       => 'View Customers',
            'description' => 'Browse customer profiles, balances, and contacts',
        ],
        'customers.create' => [
            'group'       => 'Customers',
            'label'       => 'Create Customers',
            'description' => 'Add new customer accounts and billing addresses',
        ],
        'customers.update' => [
            'group'       => 'Customers',
            'label'       => 'Update Customers',
            'description' => 'Edit customer credit limits, GSTINs, and details',
        ],
        'customers.delete' => [
            'group'       => 'Customers',
            'label'       => 'Delete Customers',
            'description' => 'Archive or remove customer accounts',
        ],
        'customers.export' => [
            'group'       => 'Customers',
            'label'       => 'Export Customers',
            'description' => 'Download customer master list to CSV',
        ],
        'customers.import' => [
            'group'       => 'Customers',
            'label'       => 'Import Customers',
            'description' => 'Bulk import customer accounts from spreadsheet',
        ],
        'customers.ledger.view' => [
            'group'       => 'Customers',
            'label'       => 'View Customer Ledger',
            'description' => 'Access transactional debit/credit statements',
        ],

        // ==========================================
        // 6. SUPPLIERS & PURCHASING
        // ==========================================
        'suppliers.view' => [
            'group'       => 'Suppliers',
            'label'       => 'View Suppliers',
            'description' => 'Browse vendor profiles, terms, and purchase records',
        ],
        'suppliers.create' => [
            'group'       => 'Suppliers',
            'label'       => 'Create Suppliers',
            'description' => 'Register new vendors and trade suppliers',
        ],
        'suppliers.update' => [
            'group'       => 'Suppliers',
            'label'       => 'Update Suppliers',
            'description' => 'Edit supplier contact points and payment terms',
        ],
        'suppliers.delete' => [
            'group'       => 'Suppliers',
            'label'       => 'Delete Suppliers',
            'description' => 'Archive or remove supplier records',
        ],
        'suppliers.export' => [
            'group'       => 'Suppliers',
            'label'       => 'Export Suppliers',
            'description' => 'Download supplier records to CSV',
        ],
        'purchases.view' => [
            'group'       => 'Purchases',
            'label'       => 'View Purchase Invoices',
            'description' => 'Inspect purchase invoices, bills, and purchase orders',
        ],
        'purchases.create' => [
            'group'       => 'Purchases',
            'label'       => 'Create Purchase Invoices',
            'description' => 'Record inward purchase invoices and bills',
        ],
        'purchases.update' => [
            'group'       => 'Purchases',
            'label'       => 'Update Purchase Invoices',
            'description' => 'Edit unapproved purchase invoices and items',
        ],
        'purchases.delete' => [
            'group'       => 'Purchases',
            'label'       => 'Delete Purchase Invoices',
            'description' => 'Delete or void unposted purchase invoices',
        ],
        'purchases.export' => [
            'group'       => 'Purchases',
            'label'       => 'Export Purchase Records',
            'description' => 'Download purchase registers and tax summaries',
        ],

        // ==========================================
        // 7. SALES & INVOICES
        // ==========================================
        'invoices.view' => [
            'group'       => 'Invoices',
            'label'       => 'View Sales Invoices',
            'description' => 'Browse tax invoices, quotations, and proformas',
        ],
        'invoices.create' => [
            'group'       => 'Invoices',
            'label'       => 'Create Sales Invoices',
            'description' => 'Generate new sales invoices and quotations',
        ],
        'invoices.update' => [
            'group'       => 'Invoices',
            'label'       => 'Update Sales Invoices',
            'description' => 'Edit invoice line items, discounts, and terms',
        ],
        'invoices.delete' => [
            'group'       => 'Invoices',
            'label'       => 'Delete Sales Invoices',
            'description' => 'Cancel or void sales invoices',
        ],
        'invoices.export' => [
            'group'       => 'Invoices',
            'label'       => 'Export Sales Invoices',
            'description' => 'Export sales invoice registers and GST data',
        ],
        'invoices.print' => [
            'group'       => 'Invoices',
            'label'       => 'Print Sales Invoices',
            'description' => 'Download or print PDF copies of sales invoices',
        ],
        'sales.returns.view' => [
            'group'       => 'Sales Returns',
            'label'       => 'View Sales Returns',
            'description' => 'Browse credit notes and sales return documents',
        ],
        'sales.returns.create' => [
            'group'       => 'Sales Returns',
            'label'       => 'Create Sales Returns',
            'description' => 'Issue credit notes for customer item returns',
        ],
        'sales.returns.update' => [
            'group'       => 'Sales Returns',
            'label'       => 'Update Sales Returns',
            'description' => 'Edit pending sales return documents',
        ],
        'sales.returns.delete' => [
            'group'       => 'Sales Returns',
            'label'       => 'Delete Sales Returns',
            'description' => 'Void or delete unposted sales returns',
        ],
        'sales.returns.export' => [
            'group'       => 'Sales Returns',
            'label'       => 'Export Sales Returns',
            'description' => 'Export sales return registers',
        ],
        'pos.view' => [
            'group'       => 'Point of Sale',
            'label'       => 'Access Point of Sale (POS)',
            'description' => 'Open the rapid retail point of sale terminal',
        ],
        'pos.create_sale' => [
            'group'       => 'Point of Sale',
            'label'       => 'Complete POS Sales',
            'description' => 'Post sales transactions from the POS terminal',
        ],

        // ==========================================
        // CRM & QUOTATIONS
        // ==========================================
        'quotations.view' => [
            'group'       => 'CRM & Quotations',
            'label'       => 'View Quotations',
            'description' => 'Browse and inspect sales quotations and price proposals',
        ],
        'quotations.create' => [
            'group'       => 'CRM & Quotations',
            'label'       => 'Create Quotations',
            'description' => 'Create new sales quotations and proposals',
        ],
        'quotations.update' => [
            'group'       => 'CRM & Quotations',
            'label'       => 'Update Quotations',
            'description' => 'Edit quotation details, line items, discounts, and terms',
        ],
        'quotations.delete' => [
            'group'       => 'CRM & Quotations',
            'label'       => 'Delete Quotations',
            'description' => 'Cancel or delete sales quotations',
        ],
        'quotations.convert' => [
            'group'       => 'CRM & Quotations',
            'label'       => 'Convert Quotations',
            'description' => 'Convert approved quotations to sales invoices or sales orders',
        ],
        'leads.view' => [
            'group'       => 'CRM & Leads',
            'label'       => 'View Leads',
            'description' => 'Browse sales leads and customer acquisition pipeline',
        ],
        'leads.create' => [
            'group'       => 'CRM & Leads',
            'label'       => 'Create Leads',
            'description' => 'Capture and log prospective customer leads',
        ],
        'leads.update' => [
            'group'       => 'CRM & Leads',
            'label'       => 'Update Leads',
            'description' => 'Update lead status, qualification, notes, and follow-ups',
        ],
        'leads.delete' => [
            'group'       => 'CRM & Leads',
            'label'       => 'Delete Leads',
            'description' => 'Remove leads from CRM pipeline',
        ],
        'leads.convert' => [
            'group'       => 'CRM & Leads',
            'label'       => 'Convert Leads',
            'description' => 'Convert qualified leads into active customer accounts',
        ],
        'contacts.view' => [
            'group'       => 'CRM & Contacts',
            'label'       => 'View Contacts',
            'description' => 'Browse business contacts and directory',
        ],
        'contacts.create' => [
            'group'       => 'CRM & Contacts',
            'label'       => 'Create Contacts',
            'description' => 'Add new business contacts and stakeholders',
        ],
        'contacts.update' => [
            'group'       => 'CRM & Contacts',
            'label'       => 'Update Contacts',
            'description' => 'Update contact profiles and communication channels',
        ],
        'contacts.delete' => [
            'group'       => 'CRM & Contacts',
            'label'       => 'Delete Contacts',
            'description' => 'Remove contacts from address directory',
        ],
        'opportunities.view' => [
            'group'       => 'CRM',
            'label'       => 'View Opportunities',
            'description' => 'Browse sales pipeline opportunities',
        ],
        'campaigns.view' => [
            'group'       => 'CRM',
            'label'       => 'View Campaigns',
            'description' => 'Browse marketing campaigns',
        ],

        // ==========================================
        // 7. SUPPORT TICKETS & SERVICE DESK
        // ==========================================
        'support_tickets.view' => [
            'group'       => 'Support Tickets',
            'label'       => 'View Support Tickets',
            'description' => 'Browse and inspect assigned or department support tickets',
        ],
        'support_tickets.view_all' => [
            'group'       => 'Support Tickets',
            'label'       => 'View All Company Support Tickets',
            'description' => 'View all tickets across all agents, departments, and customers',
        ],
        'support_tickets.create' => [
            'group'       => 'Support Tickets',
            'label'       => 'Create Support Ticket',
            'description' => 'Create new support tickets from ERP, CRM, or customer channels',
        ],
        'support_tickets.update' => [
            'group'       => 'Support Tickets',
            'label'       => 'Update Support Ticket',
            'description' => 'Modify ticket details, subject, category, and due dates',
        ],
        'support_tickets.delete' => [
            'group'       => 'Support Tickets',
            'label'       => 'Delete / Archive Support Ticket',
            'description' => 'Delete or archive support tickets',
        ],
        'support_tickets.assign' => [
            'group'       => 'Support Tickets',
            'label'       => 'Assign Support Ticket',
            'description' => 'Assign unassigned tickets to staff members',
        ],
        'support_tickets.reassign' => [
            'group'       => 'Support Tickets',
            'label'       => 'Reassign Support Ticket',
            'description' => 'Reassign active tickets to another agent or department',
        ],
        'support_tickets.change_priority' => [
            'group'       => 'Support Tickets',
            'label'       => 'Change Ticket Priority',
            'description' => 'Escalate or change ticket priority level and recalculate SLA',
        ],
        'support_tickets.change_status' => [
            'group'       => 'Support Tickets',
            'label'       => 'Change Ticket Status',
            'description' => 'Transition ticket status across lifecycle stages',
        ],
        'support_tickets.comment' => [
            'group'       => 'Support Tickets',
            'label'       => 'Post Public Reply',
            'description' => 'Post public replies visible to customers and support staff',
        ],
        'support_tickets.internal_note' => [
            'group'       => 'Support Tickets',
            'label'       => 'Post Internal Note',
            'description' => 'Post private staff-only notes on support tickets',
        ],
        'support_tickets.view_internal_notes' => [
            'group'       => 'Support Tickets',
            'label'       => 'View Internal Notes',
            'description' => 'Inspect confidential internal staff notes on tickets',
        ],
        'support_tickets.manage_attachments' => [
            'group'       => 'Support Tickets',
            'label'       => 'Manage Attachments',
            'description' => 'Upload and manage files attached to support tickets',
        ],
        'support_tickets.download_attachments' => [
            'group'       => 'Support Tickets',
            'label'       => 'Download Attachments',
            'description' => 'Download protected attachment files from tickets',
        ],
        'support_tickets.resolve' => [
            'group'       => 'Support Tickets',
            'label'       => 'Resolve Support Ticket',
            'description' => 'Mark support tickets as resolved with resolution details',
        ],
        'support_tickets.reopen' => [
            'group'       => 'Support Tickets',
            'label'       => 'Reopen Support Ticket',
            'description' => 'Reopen previously resolved or closed tickets',
        ],
        'support_tickets.close' => [
            'group'       => 'Support Tickets',
            'label'       => 'Close Support Ticket',
            'description' => 'Permanently close resolved support tickets',
        ],
        'support_tickets.manage_sla' => [
            'group'       => 'Support Tickets',
            'label'       => 'Manage Ticket SLA',
            'description' => 'Configure and override SLA targets and response times',
        ],
        'support_tickets.view_analytics' => [
            'group'       => 'Support Tickets',
            'label'       => 'View Ticket Analytics',
            'description' => 'Access service desk KPI metrics, response times, and resolution rates',
        ],
        'support_tickets.export' => [
            'group'       => 'Support Tickets',
            'label'       => 'Export Support Tickets',
            'description' => 'Export support ticket records and metrics to CSV',
        ],

        // ==========================================
        // 8. FINANCE & ACCOUNTING
        // ==========================================
        'income_expenses.view' => [
            'group'       => 'Income & Expenses',
            'label'       => 'View Income & Expenses',
            'description' => 'Inspect income entries, expense vouchers, and categories',
        ],
        'income_expenses.create' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Record Income & Expenses',
            'description' => 'Create income receipts and expense vouchers',
        ],
        'income_expenses.edit' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Edit Income & Expenses',
            'description' => 'Update recorded income or expense entries',
        ],
        'income_expenses.delete' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Delete Income & Expenses',
            'description' => 'Remove or reverse income and expense vouchers',
        ],
        'income_expenses.export' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Export Income & Expenses',
            'description' => 'Download income and expense reports to Excel/CSV',
        ],
        'income_expenses.manage_categories' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Manage Categories',
            'description' => 'Create and edit income and expense chart categories',
        ],
        'income_expenses.manage_accounts' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Manage Accounts',
            'description' => 'Manage income and expense bank and cash accounts',
        ],
        'income_expenses.manage_recurring' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Manage Recurring Entries',
            'description' => 'Manage recurring schedules for repetitive bills and income',
        ],
        'income_expenses.view_reports' => [
            'group'       => 'Income & Expenses',
            'label'       => 'View Income & Expense Reports',
            'description' => 'Inspect comprehensive financial analytics and category breakdowns',
        ],
        'income_expenses.approve' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Approve Expenses',
            'description' => 'Authorize and approve submitted expense vouchers',
        ],
        'income_expenses.reject' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Reject Expenses',
            'description' => 'Reject submitted expense vouchers',
        ],
        'income_expenses.reverse' => [
            'group'       => 'Income & Expenses',
            'label'       => 'Reverse Expenses',
            'description' => 'Reverse posted income or expense transactions',
        ],
        'accounting.view' => [
            'group'       => 'Accounting',
            'label'       => 'View Accounting Records',
            'description' => 'Inspect chart of accounts, bank balances, and journals',
        ],
        'accounting.manage' => [
            'group'       => 'Accounting',
            'label'       => 'Manage Accounting Accounts',
            'description' => 'Create and modify bank/cash accounts and ledgers',
        ],

        // ==========================================
        // 8B. BANK & CASH RECONCILIATION
        // ==========================================
        'banking.accounts.view' => [
            'group'       => 'Banking & Cash',
            'label'       => 'View Bank & Cash Accounts',
            'description' => 'Browse bank accounts, cash drawers, and running book balances',
        ],
        'banking.accounts.manage' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Manage Bank & Cash Accounts',
            'description' => 'Create, modify, and configure bank accounts and cash drawers',
        ],
        'banking.transactions.view' => [
            'group'       => 'Banking & Cash',
            'label'       => 'View Account Transactions',
            'description' => 'Inspect account ledgers, deposits, withdrawals, and internal transfers',
        ],
        'banking.transactions.manage' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Manage Transactions & Transfers',
            'description' => 'Record deposits, withdrawals, adjustments, and inter-account transfers',
        ],
        'banking.cash_closing.view' => [
            'group'       => 'Banking & Cash',
            'label'       => 'View Cash Closings',
            'description' => 'Inspect daily cash register closings and count sheets',
        ],
        'banking.cash_closing.manage' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Submit Cash Closing',
            'description' => 'Count physical cash and submit daily register closings',
        ],
        'banking.cash_closing.approve' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Approve Cash Variances',
            'description' => 'Authorize and approve cash shortage or excess adjustments',
        ],
        'banking.statements.upload' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Upload Bank Statements',
            'description' => 'Upload, parse, and import CSV, Excel, and PDF bank statements',
        ],
        'banking.reconciliation.view' => [
            'group'       => 'Banking & Cash',
            'label'       => 'View Bank Reconciliation',
            'description' => 'Inspect bank statement matches, outstanding items, and reconciliation dashboard',
        ],
        'banking.reconciliation.manage' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Perform Bank Reconciliation',
            'description' => 'Confirm matches, split settlements, create adjustments, and approve reconciliations',
        ],
        'banking.rules.view' => [
            'group'       => 'Banking & Cash',
            'label'       => 'View Learned Reconciliation Rules',
            'description' => 'Inspect automated pattern recognition rules and merchant mappings',
        ],
        'banking.rules.manage' => [
            'group'       => 'Banking & Cash',
            'label'       => 'Manage Reconciliation Rules',
            'description' => 'Create, edit, toggle, and delete learned matching rules',
        ],

        // ==========================================
        // 8C. CASH DRAWER MANAGEMENT
        // ==========================================
        'finance.cash_drawer.view' => [
            'group'       => 'Cash Drawer',
            'label'       => 'View Cash Drawers',
            'description' => 'Browse cash drawers, active sessions, and cash balances',
        ],
        'finance.cash_drawer.create' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Create Cash Drawers',
            'description' => 'Register and configure new cash drawers for branches',
        ],
        'finance.cash_drawer.open' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Open Cash Drawer Session',
            'description' => 'Count denominations and open daily cash drawer sessions',
        ],
        'finance.cash_drawer.close' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Close Cash Drawer Session',
            'description' => 'Count closing cash and submit daily register closing reconciliation',
        ],
        'finance.cash_drawer.cash_in' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Record Cash In',
            'description' => 'Enter cash-in receipts, customer cash, and cash float deposits',
        ],
        'finance.cash_drawer.cash_out' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Record Cash Out',
            'description' => 'Enter cash-out disbursements, staff expenses, and cash payments',
        ],
        'finance.cash_drawer.transfer' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Transfer Cash',
            'description' => 'Initiate, receive, and confirm inter-drawer and cross-branch cash transfers',
        ],
        'finance.cash_drawer.adjust' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Adjust Cash Balance',
            'description' => 'Perform authorized opening and closing cash adjustments with audit trail',
        ],
        'finance.cash_drawer.approve' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Approve Cash Discrepancies',
            'description' => 'Review and approve closing cash shortage or excess discrepancies',
        ],
        'finance.cash_drawer.report' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Cash Drawer Reports',
            'description' => 'Inspect daily cash book, cashier summaries, differences, and export logs',
        ],
        'finance.cash_drawer.manage' => [
            'group'       => 'Cash Drawer',
            'label'       => 'Full Cash Drawer Management',
            'description' => 'Full administrative control over cash drawers, sessions, and settings',
        ],

        // ==========================================
        // 9. HR & PAYROLL
        // ==========================================
        'employees.view' => [
            'group'       => 'Employees',
            'label'       => 'View Employees',
            'description' => 'Browse staff directory, departments, and designations',
        ],
        'employees.create' => [
            'group'       => 'Employees',
            'label'       => 'Create Employees',
            'description' => 'Onboard new staff and add personnel profiles',
        ],
        'employees.update' => [
            'group'       => 'Employees',
            'label'       => 'Update Employees',
            'description' => 'Modify staff information, salaries, and bank details',
        ],
        'employees.delete' => [
            'group'       => 'Employees',
            'label'       => 'Delete Employees',
            'description' => 'Archive or terminate employee profiles',
        ],
        'employees.export' => [
            'group'       => 'Employees',
            'label'       => 'Export Employees',
            'description' => 'Download employee registers to spreadsheet',
        ],
        'attendance.view' => [
            'group'       => 'Attendance',
            'label'       => 'View Attendance',
            'description' => 'Inspect daily clock-ins, biometric logs, and timesheets',
        ],
        'attendance.create' => [
            'group'       => 'Attendance',
            'label'       => 'Record Attendance',
            'description' => 'Manually log or correct daily staff attendance',
        ],
        'attendance.update' => [
            'group'       => 'Attendance',
            'label'       => 'Update Attendance',
            'description' => 'Modify timesheet hours and approve punch adjustments',
        ],
        'attendance.delete' => [
            'group'       => 'Attendance',
            'label'       => 'Delete Attendance',
            'description' => 'Void erroneous attendance records',
        ],
        'payroll.view' => [
            'group'       => 'Payroll',
            'label'       => 'View Payroll',
            'description' => 'Inspect monthly payroll summaries and payslips',
        ],
        'payroll.create' => [
            'group'       => 'Payroll',
            'label'       => 'Generate Payroll Run',
            'description' => 'Compute monthly salary sheets and deductions',
        ],
        'payroll.approve' => [
            'group'       => 'Payroll',
            'label'       => 'Approve Payroll',
            'description' => 'Authorize salary payouts and bank transfer orders',
        ],
        'payroll.export' => [
            'group'       => 'Payroll',
            'label'       => 'Export Payroll Reports',
            'description' => 'Download monthly payroll registers and bank advice sheets',
        ],

        // ==========================================
        // 10. NOTIFICATIONS, MARKETING & AI
        // ==========================================
        'notifications.view' => [
            'group'       => 'Notifications',
            'label'       => 'View Notifications',
            'description' => 'Access notification center and message queue status',
        ],
        'notifications.manage' => [
            'group'       => 'Notifications',
            'label'       => 'Manage Notifications',
            'description' => 'Configure automated alert rules, SMS, and WhatsApp triggers',
        ],
        // ==========================================
        // WHATSAPP (WUAPI) INTEGRATION PERMISSIONS
        // ==========================================
        'whatsapp.view' => [
            'group'       => 'WhatsApp',
            'label'       => 'View WhatsApp Outbox',
            'description' => 'View WhatsApp dashboard, message outbox, and delivery statuses',
        ],
        'whatsapp.manage_settings' => [
            'group'       => 'WhatsApp',
            'label'       => 'Manage WhatsApp Settings',
            'description' => 'Configure Wuapi credentials, automation rules, and connected accounts',
        ],
        'whatsapp.send_invoice' => [
            'group'       => 'WhatsApp',
            'label'       => 'Send Invoices via WhatsApp',
            'description' => 'Dispatch tax invoices and PDF documents to customers via WhatsApp',
        ],
        'whatsapp.send_ledger' => [
            'group'       => 'WhatsApp',
            'label'       => 'Send Ledgers via WhatsApp',
            'description' => 'Dispatch statement of accounts and ledger PDFs via WhatsApp',
        ],
        'whatsapp.send_receipt' => [
            'group'       => 'WhatsApp',
            'label'       => 'Send Receipts via WhatsApp',
            'description' => 'Dispatch payment receipts and acknowledgments via WhatsApp',
        ],
        'whatsapp.send_reminder' => [
            'group'       => 'WhatsApp',
            'label'       => 'Send Reminders via WhatsApp',
            'description' => 'Dispatch payment due and outstanding balance reminders via WhatsApp',
        ],
        // ==========================================
        // FAST2SMS INTEGRATION PERMISSIONS
        // ==========================================
        'sms.view' => [
            'group'       => 'SMS Gateway',
            'label'       => 'View SMS Gateway',
            'description' => 'View Fast2SMS wallet balance, message outbox, and delivery statuses',
        ],
        'sms.manage_settings' => [
            'group'       => 'SMS Gateway',
            'label'       => 'Manage SMS Settings',
            'description' => 'Configure Fast2SMS API key, routes, sender ID, and custom templates',
        ],
        'sms.send' => [
            'group'       => 'SMS Gateway',
            'label'       => 'Send SMS Notifications',
            'description' => 'Dispatch live SMS for invoices, receipts, payment reminders, and test messages',
        ],
        'marketing.view' => [
            'group'       => 'Marketing',
            'label'       => 'View Marketing',
            'description' => 'Inspect campaign calendars and analytics',
        ],
        'marketing.manage' => [
            'group'       => 'Marketing',
            'label'       => 'Manage Marketing Posts',
            'description' => 'Schedule social media posts and promotional messages',
        ],
        'ai.assistant.view' => [
            'group'       => 'AI Assistant',
            'label'       => 'Access AI Assistant',
            'description' => 'Interact with ERP natural language query and insights',
        ],
        'ai.providers.manage' => [
            'group'       => 'AI Assistant',
            'label'       => 'Manage AI Providers',
            'description' => 'Configure Gemini API keys and fallback models',
        ],

        // ==========================================
        // 10B. BIOMETRIC DEVICES & HARDWARE
        // ==========================================
        'biometric.devices.view' => [
            'group'       => 'Biometric Devices',
            'label'       => 'View Biometric Devices',
            'description' => 'Inspect ESP32 biometric devices, hardware telemetry, and online status',
        ],
        'biometric.devices.manage' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Manage Biometric Devices',
            'description' => 'Register, edit, restart, and manage remote commands on biometric devices',
        ],
        'biometric.devices.delete' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Delete Biometric Devices',
            'description' => 'Permanently remove registered biometric hardware terminals from NixaERP',
        ],
        'biometric.devices.network.manage' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Manage Device Wi-Fi Network',
            'description' => 'Remotely configure Wi-Fi SSID and security credentials on ESP32 devices',
        ],
        'biometric.devices.firmware.update' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Update Device OTA Firmware',
            'description' => 'Upload binary releases and dispatch remote over-the-air firmware updates',
        ],
        'biometric.fingerprints.view' => [
            'group'       => 'Biometric Devices',
            'label'       => 'View Fingerprint Registrations',
            'description' => 'Inspect employee sensor slot assignments and biometric enrollment statuses',
        ],
        'biometric.fingerprints.enroll' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Enroll Employee Fingerprints',
            'description' => 'Dispatch live physical sensor enrollment commands for employees',
        ],
        'biometric.fingerprints.delete' => [
            'group'       => 'Biometric Devices',
            'label'       => 'Delete Employee Fingerprints',
            'description' => 'Remotely purge stored fingerprint templates from biometric sensor hardware',
        ],
        'biometric.devices.audit.view' => [
            'group'       => 'Biometric Devices',
            'label'       => 'View Device Command Audit',
            'description' => 'Inspect remote command execution history, acknowledgements, and failure logs',
        ],

        // ==========================================
        // DELIVERY & LOGISTICS MANAGEMENT
        // ==========================================
        'delivery.orders.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Delivery Orders',
            'description' => 'List and inspect invoice delivery orders, schedules, and customer addresses',
        ],
        'delivery.orders.create' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Create Delivery Order',
            'description' => 'Create delivery orders linked to sales invoices',
        ],
        'delivery.orders.update' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Update Delivery Order',
            'description' => 'Modify delivery destination address, contact, and instructions',
        ],
        'delivery.orders.schedule' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Schedule Delivery',
            'description' => 'Assign expected delivery date and time slots',
        ],
        'delivery.orders.reschedule' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Reschedule Delivery',
            'description' => 'Postpone or reschedule delivery orders',
        ],
        'delivery.orders.cancel' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Cancel Delivery',
            'description' => 'Cancel pending delivery orders',
        ],
        'delivery.orders.confirm' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Confirm Delivery',
            'description' => 'Record delivery confirmation, receiver proof, and partial delivery',
        ],
        'delivery.vehicles.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Vehicles',
            'description' => 'List and inspect carrier vehicles, capacities, and availability',
        ],
        'delivery.vehicles.create' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Create Vehicle',
            'description' => 'Register new delivery vehicles and carriers',
        ],
        'delivery.vehicles.update' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Update Vehicle',
            'description' => 'Modify vehicle specifications, driver bindings, and maintenance status',
        ],
        'delivery.vehicles.manage' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Manage Vehicles',
            'description' => 'Full administrative control over delivery vehicle fleet',
        ],
        'delivery.drivers.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Drivers',
            'description' => 'List and inspect delivery drivers and availability',
        ],
        'delivery.drivers.manage' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Manage Drivers',
            'description' => 'Register, update, and manage delivery drivers',
        ],
        'delivery.trips.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Trips',
            'description' => 'Inspect multi-order vehicle trips and routes',
        ],
        'delivery.trips.create' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Create Trip',
            'description' => 'Plan and combine multiple customer orders into a single vehicle trip',
        ],
        'delivery.trips.update' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Update Trip',
            'description' => 'Modify trip details, route sequence, and assignments',
        ],
        'delivery.trips.assign_vehicle' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Assign Vehicle & Driver',
            'description' => 'Allocate carrier vehicles and drivers to delivery trips',
        ],
        'delivery.trips.dispatch' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Dispatch Trip',
            'description' => 'Authorize and record departure of loaded vehicle on road',
        ],
        'delivery.trips.close' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Close Trip',
            'description' => 'Finalize completed trip and release vehicle and driver',
        ],
        'delivery.trips.cancel' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Cancel Trip',
            'description' => 'Cancel planned or dispatched delivery trips and release fleet',
        ],
        'delivery.routes.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Routes',
            'description' => 'View map routes, area groupings, and stops',
        ],
        'delivery.routes.manage' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Manage Routes',
            'description' => 'Reorder stops and configure delivery routes',
        ],
        'delivery.loading.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Loading Checklist',
            'description' => 'View warehouse-wise product picking checklists for trips',
        ],
        'delivery.loading.manage' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Manage Loading',
            'description' => 'Record picked quantities and godown picking checkpoints',
        ],
        'delivery.loading.confirm' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Confirm Loading',
            'description' => 'Verify and finalize loading before vehicle dispatch',
        ],
        'delivery.costs.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Transport Costs',
            'description' => 'View trip transportation costs and invoice-wise allocations',
        ],
        'delivery.costs.manage' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Manage Transport Costs',
            'description' => 'Allocate trip expenses proportionally or equally across orders',
        ],
        'delivery.costs.approve' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Approve Transport Costs',
            'description' => 'Approve final transportation cost allocations',
        ],
        'delivery.reports.view' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'View Delivery Reports',
            'description' => 'Access delivery performance, vehicle utilization, and trip analytics',
        ],
        'delivery.reports.export' => [
            'group'       => 'Logistics & Delivery',
            'label'       => 'Export Delivery Reports',
            'description' => 'Export logistics and delivery reports to CSV / Excel',
        ],

        // ==========================================
        // MULTI-TENANT & SCOPE ACCESS CONTROL
        // ==========================================
        'tenant.context.view' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'View Tenant Context',
            'description' => 'Inspect active company and branch tenant boundaries',
        ],
        'tenant.context.switch' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'Switch Tenant Context',
            'description' => 'Switch active company or branch working context within authorized scope',
        ],
        'tenant.context.global' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'Global Multi-Tenant Access',
            'description' => 'Unrestricted cross-company and cross-branch administrative access',
        ],
        'tenant.company.view' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'View Company Context',
            'description' => 'Access and view company-wide tenant information',
        ],
        'tenant.branch.view' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'View Branch Context',
            'description' => 'Access and view branch-level tenant information',
        ],
        'tenant.context.company' => [
            'group'       => 'Multi-Tenant',
            'label'       => 'Company Scope (All Branches)',
            'description' => 'Operate across all branches within assigned company',
        ],

        // ==========================================
        // DASHBOARD & ANALYTICS
        // ==========================================
        'dashboard.view' => [
            'group'       => 'Dashboard',
            'label'       => 'View Dashboard & Analytics',
            'description' => 'Access system dashboard analytics, KPI widgets, and regional sales heatmaps',
        ],

        // ==========================================
        // AI DEMAND INTELLIGENCE & FORECASTING
        // ==========================================
        'demand_intelligence.view' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'View Demand Intelligence',
            'description' => 'Access AI demand forecasting, customer buying predictions, and replenishment intelligence',
        ],
        'demand_intelligence.forecast.view' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'View Product Forecasts',
            'description' => 'View product demand forecasts, statistical trends, and seasonal predictions',
        ],
        'demand_intelligence.customer.view' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'View Customer Predictions',
            'description' => 'Access customer purchase interval predictions, churn risk, and likely products',
        ],
        'demand_intelligence.inventory.view' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'View Reorder Recommendations',
            'description' => 'View smart inventory replenishment points, stockout risks, and dead stock analysis',
        ],
        'demand_intelligence.reorder.manage' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'Manage Reorders & Draft POs',
            'description' => 'Approve inventory replenishment recommendations and generate draft purchase orders',
        ],
        'demand_intelligence.settings.manage' => [
            'group'       => 'Demand Intelligence',
            'label'       => 'Manage Demand Settings',
            'description' => 'Configure forecasting parameters, lead time defaults, and seasonal festival calendars',
        ],

        // ==========================================
        // CUSTOMER & INVOICE ANALYTICS
        // ==========================================
        'analytics.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Customer & Invoice Analytics',
            'description' => 'Access the Customer & Invoice Analytics workspace',
        ],
        'analytics.customers.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Customer Analytics',
            'description' => 'View customer analytics overview, purchase history, and customer intelligence',
        ],
        'analytics.customers.returning.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Returning Customer Analytics',
            'description' => 'View returning vs new customer counts, acquisition, and repeat frequency',
        ],
        'analytics.customers.retention.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Customer Retention & Cohorts',
            'description' => 'View customer retention rates, churn indicators, and cohort analysis',
        ],
        'analytics.customers.segments.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Customer Segmentation & RFM',
            'description' => 'View rule-based customer segments and RFM scoring',
        ],
        'analytics.customers.financials.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Customer Financial Analytics',
            'description' => 'Access restricted customer revenue, outstanding balance, CLV, and payment totals',
        ],
        'analytics.invoices.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Invoice Analytics',
            'description' => 'Access invoice analytics, trends, payment analysis, and returns breakdown',
        ],
        'analytics.products.repeat_purchase.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Product Repeat Purchase Analytics',
            'description' => 'Analyze product and category repeat purchase behavior',
        ],
        'analytics.salesperson.performance.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Salesperson Performance Analytics',
            'description' => 'View salesperson invoice and customer retention performance',
        ],
        'analytics.branch.performance.view' => [
            'group'       => 'Analytics',
            'label'       => 'View Branch Performance Analytics',
            'description' => 'View branch-wise invoice and customer analytics performance',
        ],
        'analytics.export' => [
            'group'       => 'Analytics',
            'label'       => 'Export Analytics Reports',
            'description' => 'Export customer, cohort, product repeat, and invoice analytics to CSV/Excel',
        ],
    ];

    /**
     * Complete mapping of legacy / alternate aliases to their canonical keys.
     * Ensures all existing route checks, frontend permissions, and legacy database
     * records resolve seamlessly without breaking any existing assignment.
     */
    private static array $aliasMap = [
        // --- Demand Intelligence ---
        'demand_intelligence:view'              => 'demand_intelligence.view',
        'view demand intelligence'              => 'demand_intelligence.view',
        'demand_intelligence.forecast:view'     => 'demand_intelligence.forecast.view',
        'view product forecasts'                => 'demand_intelligence.forecast.view',
        'demand_intelligence.customer:view'     => 'demand_intelligence.customer.view',
        'view customer predictions'             => 'demand_intelligence.customer.view',
        'demand_intelligence.inventory:view'    => 'demand_intelligence.inventory.view',
        'view reorder recommendations'          => 'demand_intelligence.inventory.view',
        'demand_intelligence.reorder:manage'    => 'demand_intelligence.reorder.manage',
        'manage reorders'                       => 'demand_intelligence.reorder.manage',

        // --- Customer & Invoice Analytics ---
        'analytics:view'                            => 'analytics.view',
        'view customer invoice analytics'           => 'analytics.view',
        'analytics.customers:view'                  => 'analytics.customers.view',
        'analytics.customers.returning:view'        => 'analytics.customers.returning.view',
        'analytics.customers.retention:view'        => 'analytics.customers.retention.view',
        'analytics.customers.segments:view'         => 'analytics.customers.segments.view',
        'analytics.customers.financials:view'       => 'analytics.customers.financials.view',
        'analytics.invoices:view'                   => 'analytics.invoices.view',
        'analytics.products.repeat_purchase:view'   => 'analytics.products.repeat_purchase.view',
        'analytics.salesperson.performance:view'    => 'analytics.salesperson.performance.view',
        'analytics.branch.performance:view'         => 'analytics.branch.performance.view',
        'analytics:export'                          => 'analytics.export',

        // --- Dashboard & Analytics ---
        'view dashboard'                        => 'dashboard.view',
        'dashboard:view'                        => 'dashboard.view',
        'dashboard.view'                        => 'dashboard.view',
        'view dashboard analytics'              => 'dashboard.view',
        'view dashboard district sales'         => 'dashboard.view',
        'view dashboard payment summary'        => 'dashboard.view',
        'view dashboard inventory summary'      => 'dashboard.view',
        'view dashboard invoice count summary'  => 'dashboard.view',
        'view dashboard invoice amount summary' => 'dashboard.view',
        'view dashboard business health'        => 'dashboard.view',
        'view dashboard forecast'               => 'dashboard.view',
        'view dashboard risks'                  => 'dashboard.view',
        'view dashboard anomalies'              => 'dashboard.view',
        'view dashboard rankings'               => 'dashboard.view',
        'view dashboard hero product'           => 'dashboard.view',
        'view dashboard hero customer'          => 'dashboard.view',
        'view new vs existing customer sales'   => 'dashboard.view',
        'view dashboard profit'                 => 'dashboard.view',
        'view dashboard profit summary'         => 'dashboard.view',
        'view dashboard low stock'              => 'dashboard.view',
        'view dashboard top customers'          => 'dashboard.view',
        'view dashboard top vendors'            => 'dashboard.view',
        'view dashboard purchase due'           => 'dashboard.view',
        'view dashboard login activity'         => 'dashboard.view',

        // --- Warehouses & WMS ---
        'view warehouses'               => 'wms.warehouses.view',
        'warehouses.view'               => 'wms.warehouses.view',
        'warehouses:view'               => 'wms.warehouses.view',
        'create warehouses'             => 'wms.warehouses.create',
        'warehouses.create'             => 'wms.warehouses.create',
        'warehouses:create'             => 'wms.warehouses.create',
        'edit warehouses'               => 'wms.warehouses.update',
        'warehouses.update'             => 'wms.warehouses.update',
        'warehouses:edit'               => 'wms.warehouses.update',
        'delete warehouses'             => 'wms.warehouses.archive',
        'warehouses.delete'             => 'wms.warehouses.archive',
        'warehouses:delete'             => 'wms.warehouses.archive',
        'export warehouses'             => 'wms.reports.export',
        'warehouses.export'             => 'wms.reports.export',
        'view inventory'                => 'wms.inventory.view',
        'manage inventory'              => 'wms.inventory.view',
        'adjust stock'                  => 'wms.stock.adjustment.create',
        'import inventory'              => 'wms.inventory.import',
        'export inventory'              => 'wms.reports.export',
        'download inventory template'   => 'wms.documents.download',
        'view low stock products'       => 'wms.inventory.view',

        // --- Users & Roles ---
        'view users'                    => 'users.view',
        'users.view'                    => 'users.view',
        'users:view'                    => 'users.view',
        'create users'                  => 'users.create',
        'users.create'                  => 'users.create',
        'edit users'                    => 'users.update',
        'users.update'                  => 'users.update',
        'delete users'                  => 'users.delete',
        'users.delete'                  => 'users.delete',
        'assign user roles'             => 'users.assign_roles',
        'view roles'                    => 'roles.view',
        'roles.view'                    => 'roles.view',
        'create roles'                  => 'roles.create',
        'roles.create'                  => 'roles.create',
        'edit roles'                    => 'roles.update',
        'roles.update'                  => 'roles.update',
        'delete roles'                  => 'roles.delete',
        'roles.delete'                  => 'roles.delete',
        'assign permissions'            => 'roles.assign_permissions',
        'view permissions'              => 'permissions.view',
        'permissions.view'              => 'permissions.view',
        'manage permissions'            => 'permissions.manage',
        'permissions.manage'            => 'permissions.manage',
        'create permissions'            => 'permissions.create',
        'permissions.create'            => 'permissions.create',
        'edit permissions'              => 'permissions.update',
        'permissions.edit'              => 'permissions.update',
        'permissions.update'            => 'permissions.update',
        'delete permissions'            => 'permissions.delete',
        'permissions.delete'            => 'permissions.delete',

        // --- Profile ---
        'view profile'                  => 'profile.view',
        'profile:view'                  => 'profile.view',
        'edit profile'                  => 'profile.update',
        'profile:edit'                  => 'profile.update',
        'profile:change_password'       => 'profile.change_password',
        'password.change.own'           => 'profile.change_password',
        'change password'               => 'profile.change_password',
        'password.reset.users'          => 'users.password.reset',
        'reset user password'           => 'users.password.reset',
        'password.manage.users'         => 'users.password.manage',
        'manage user password'          => 'users.password.manage',
        'password.view.audit'           => 'users.password.audit',
        'view password audit'           => 'users.password.audit',

        // --- Settings & Audit ---
        'view settings'                 => 'settings.view',
        'settings.view'                 => 'settings.view',
        'edit settings'                 => 'settings.update',
        'settings.update'               => 'settings.update',
        'view audit logs'               => 'audit_logs.view',
        'audit_logs.view'               => 'audit_logs.view',
        'export audit logs'             => 'audit_logs.export',
        'manage audit logs'             => 'audit_logs.export',
        'system.monitoring.view'        => 'system.monitoring.view',
        'monitoring.view'               => 'system.monitoring.view',
        'view monitoring'               => 'system.monitoring.view',
        'system.audit.view'             => 'system.audit.view',
        'audit.view'                    => 'system.audit.view',
        'view audit'                    => 'system.audit.view',
        'system.audit.export'           => 'system.audit.export',
        'audit.export'                  => 'system.audit.export',
        'system.monitoring.manage'      => 'system.monitoring.manage',
        'monitoring.manage'             => 'system.monitoring.manage',

        // --- Scheduled Jobs & Queue Workers ---
        'system.scheduled_jobs.view'    => 'system.scheduled_jobs.view',
        'scheduled_jobs.view'           => 'system.scheduled_jobs.view',
        'view scheduled jobs'           => 'system.scheduled_jobs.view',
        'system.scheduled_jobs.manage'  => 'system.scheduled_jobs.manage',
        'scheduled_jobs.manage'         => 'system.scheduled_jobs.manage',
        'manage scheduled jobs'         => 'system.scheduled_jobs.manage',
        'system.scheduled_jobs.execute' => 'system.scheduled_jobs.execute',
        'scheduled_jobs.execute'        => 'system.scheduled_jobs.execute',
        'execute scheduled jobs'        => 'system.scheduled_jobs.execute',
        'system.scheduled_jobs.retry'   => 'system.scheduled_jobs.retry',
        'queue.retry'                   => 'system.scheduled_jobs.retry',
        'retry queue jobs'              => 'system.scheduled_jobs.retry',
        'system.scheduled_jobs.history' => 'system.scheduled_jobs.history',
        'scheduled_jobs.history'        => 'system.scheduled_jobs.history',
        'view job history'              => 'system.scheduled_jobs.history',

        // --- Backup & Disaster Recovery ---
        'backup.view'                   => 'system.backups.view',
        'view backups'                  => 'system.backups.view',
        'backups.view'                  => 'system.backups.view',
        'backup.create'                 => 'system.backups.create',
        'create backups'                => 'system.backups.create',
        'backups.create'                => 'system.backups.create',
        'backup.restore'                => 'system.backups.restore',
        'restore backups'               => 'system.backups.restore',
        'backups.restore'               => 'system.backups.restore',
        'backup.download'               => 'system.backups.view',
        'backup.delete'                 => 'system.backups.delete',
        'delete backups'                => 'system.backups.delete',
        'backups.delete'                => 'system.backups.delete',
        'backup.settings'               => 'system.backups.settings',
        'manage backup settings'        => 'system.backups.settings',

        // --- System Maintenance Mode ---
        'system.maintenance.view'           => 'system.maintenance.view',
        'maintenance.view'                  => 'system.maintenance.view',
        'view maintenance'                  => 'system.maintenance.view',
        'system.maintenance.manage'         => 'system.maintenance.manage',
        'maintenance.manage'                => 'system.maintenance.manage',
        'manage maintenance'                => 'system.maintenance.manage',
        'system.maintenance.enable'         => 'system.maintenance.enable',
        'maintenance.enable'                => 'system.maintenance.enable',
        'enable maintenance'                => 'system.maintenance.enable',
        'system.maintenance.disable'        => 'system.maintenance.disable',
        'maintenance.disable'               => 'system.maintenance.disable',
        'disable maintenance'               => 'system.maintenance.disable',
        'system.maintenance.schedule'       => 'system.maintenance.schedule',
        'maintenance.schedule'              => 'system.maintenance.schedule',
        'schedule maintenance'              => 'system.maintenance.schedule',
        'system.maintenance.manage_message' => 'system.maintenance.manage_message',
        'maintenance.manage_message'        => 'system.maintenance.manage_message',
        'system.maintenance.view_history'   => 'system.maintenance.view_history',
        'maintenance.view_history'          => 'system.maintenance.view_history',
        'system.maintenance.bypass'         => 'system.maintenance.bypass',
        'maintenance.bypass'                => 'system.maintenance.bypass',
        'bypass maintenance'                => 'system.maintenance.bypass',

        // --- Security & Firewall ---
        'security.manage_firewall'          => 'security.firewall.manage',
        'manage firewall'                   => 'security.firewall.manage',
        'security.block_ip'                 => 'security.block_ip',
        'block ip'                          => 'security.block_ip',
        'security.unblock_ip'               => 'security.unblock_ip',
        'unblock ip'                        => 'security.unblock_ip',
        'security.manage_whitelist'         => 'security.manage_whitelist',
        'manage whitelist'                  => 'security.manage_whitelist',
        'security.manage_rate_limits'       => 'security.manage_rate_limits',
        'manage rate limits'                => 'security.manage_rate_limits',
        'security.manage_settings'          => 'security.manage_settings',
        'manage firewall settings'          => 'security.manage_settings',
        'security.view_audit_logs'          => 'security.view_audit_logs',
        'view firewall audit logs'          => 'security.view_audit_logs',
        'security.export_reports'           => 'security.export_reports',
        'export security reports'           => 'security.export_reports',

        // --- Production Diagnostics ---
        'debug.view'                        => 'debug.view',
        'debug.enable'                      => 'debug.enable',
        'debug.disable'                     => 'debug.disable',
        'debug.manage_settings'             => 'debug.manage_settings',
        'debug.view_errors'                 => 'debug.view_errors',
        'debug.view_details'                => 'debug.view_details',
        'debug.export_logs'                 => 'debug.export_logs',
        'debug.resolve_incidents'           => 'debug.resolve_incidents',
        // --- Companies & Branches ---
        'view companies'                => 'companies.view',
        'create companies'              => 'companies.create',
        'edit companies'                => 'companies.update',
        'delete companies'              => 'companies.delete',
        'view branches'                 => 'branches.view',
        'create branches'               => 'branches.create',
        'edit branches'                 => 'branches.update',
        'delete branches'               => 'branches.delete',

        // --- Products ---
        'view products'                 => 'products.view',
        'create products'               => 'products.create',
        'edit products'                 => 'products.update',
        'delete products'               => 'products.delete',
        'view purchase price'           => 'products.purchase_price.view',
        'products.purchase_price.view'  => 'products.purchase_price.view',
        'products.view_purchase_price'  => 'products.purchase_price.view',
        'products.purchase_price:view'  => 'products.purchase_price.view',
        'purchase_price.view'           => 'products.purchase_price.view',
        'view product purchase price'   => 'products.purchase_price.view',
        'products.view_cost'            => 'products.purchase_price.view',
        'edit purchase price'           => 'products.purchase_price.edit',
        'products.purchase_price.edit'  => 'products.purchase_price.edit',
        'products.edit_purchase_price'  => 'products.purchase_price.edit',
        'products.purchase_price:edit'  => 'products.purchase_price.edit',
        'purchase_price.edit'           => 'products.purchase_price.edit',

        // --- Customers ---
        'view customers'                => 'customers.view',
        'create customers'              => 'customers.create',
        'edit customers'                => 'customers.update',
        'delete customers'              => 'customers.delete',
        'export customers'              => 'customers.export',
        'import customers'              => 'customers.import',
        'view customer ledger'          => 'customers.ledger.view',

        // --- Suppliers & Purchases ---
        'view suppliers'                => 'suppliers.view',
        'suppliers:view'                => 'suppliers.view',
        'create suppliers'              => 'suppliers.create',
        'suppliers:create'              => 'suppliers.create',
        'edit suppliers'                => 'suppliers.update',
        'suppliers:edit'                => 'suppliers.update',
        'delete suppliers'              => 'suppliers.delete',
        'suppliers:delete'              => 'suppliers.delete',
        'export suppliers'              => 'suppliers.export',
        'suppliers:export'              => 'suppliers.export',
        'view purchase invoices'        => 'purchases.view',
        'view purchases'                => 'purchases.view',
        'create purchase invoices'      => 'purchases.create',
        'edit purchase invoices'        => 'purchases.update',
        'delete purchase invoices'      => 'purchases.delete',

        // --- Quotations & CRM ---
        'view sales quotations'         => 'quotations.view',
        'convert sales quotations'      => 'quotations.convert',
        'convert quotations'            => 'quotations.convert',
        'convert leads'                 => 'leads.convert',
        'create sales quotations'       => 'quotations.create',
        'edit sales quotations'         => 'quotations.update',
        'delete sales quotations'       => 'quotations.delete',
        'view quotations'               => 'quotations.view',
        'create quotations'             => 'quotations.create',
        'edit quotations'               => 'quotations.update',
        'delete quotations'             => 'quotations.delete',
        'view leads'                    => 'leads.view',
        'create leads'                  => 'leads.create',
        'edit leads'                    => 'leads.update',
        'delete leads'                  => 'leads.delete',
        'view contacts'                 => 'contacts.view',
        'create contacts'               => 'contacts.create',
        'edit contacts'                 => 'contacts.update',
        'delete contacts'               => 'contacts.delete',
        'view opportunities'            => 'opportunities.view',
        'view campaigns'                => 'campaigns.view',

        // --- Support Tickets ---
        'view tickets'                  => 'support_tickets.view',
        'view support tickets'          => 'support_tickets.view',
        'create tickets'                => 'support_tickets.create',
        'create support tickets'        => 'support_tickets.create',
        'edit tickets'                  => 'support_tickets.update',
        'edit support tickets'          => 'support_tickets.update',
        'delete tickets'                => 'support_tickets.delete',
        'delete support tickets'        => 'support_tickets.delete',
        'assign tickets'                => 'support_tickets.assign',
        'resolve tickets'               => 'support_tickets.resolve',
        'close tickets'                 => 'support_tickets.close',
        'support_tickets.edit'          => 'support_tickets.update',

        // --- Invoices & POS ---
        'view invoices'                 => 'invoices.view',
        'invoices.view'                 => 'invoices.view',
        'create invoices'               => 'invoices.create',
        'invoices.create'               => 'invoices.create',
        'edit invoices'                 => 'invoices.update',
        'invoices.update'               => 'invoices.update',
        'delete invoices'               => 'invoices.delete',
        'invoices.delete'               => 'invoices.delete',
        'export invoices'               => 'invoices.export',
        'invoices.export'               => 'invoices.export',
        'print invoices'                => 'invoices.print',
        'invoices.print'                => 'invoices.print',
        'view pos'                      => 'pos.view',
        'pos.view'                      => 'pos.view',
        'pos.create_sale'               => 'pos.create_sale',

        // --- Income & Expenses ---
        'income_expenses.view'          => 'income_expenses.view',
        'view income and expenses'      => 'income_expenses.view',
        'income_expenses.create'        => 'income_expenses.create',
        'income_expenses.edit'          => 'income_expenses.edit',
        'income_expenses.delete'        => 'income_expenses.delete',
        'income_expenses.export'        => 'income_expenses.export',

        // --- Payroll ---
        'view payroll'                  => 'payroll.view',
        'payroll:view'                  => 'payroll.view',
        'create payroll'                => 'payroll.create',
        'payroll:create'                => 'payroll.create',
        'approve payroll'               => 'payroll.approve',
        'payroll:approve'               => 'payroll.approve',
        'run payroll'                   => 'payroll.create',
        'export payroll'                => 'payroll.export',
        'payroll:download'              => 'payroll.export',

        // --- Attendance & Employees ---
        'view attendance'               => 'attendance.view',
        'create attendance'             => 'attendance.create',
        'edit attendance'               => 'attendance.update',
        'delete attendance'             => 'attendance.delete',
        'view employees'                => 'employees.view',
        'create employees'              => 'employees.create',
        'edit employees'                => 'employees.update',
        'delete employees'              => 'employees.delete',
        'export employees'              => 'employees.export',

        // --- Biometric Hardware & Device Management Aliases ---
        'view biometric devices'            => 'biometric.devices.view',
        'manage biometric devices'          => 'biometric.devices.manage',
        'register biometric device'         => 'biometric.devices.manage',
        'update biometric device'           => 'biometric.devices.manage',
        'delete biometric device'           => 'biometric.devices.delete',
        'sync biometric device'             => 'biometric.devices.manage',
        'restart biometric device'          => 'biometric.devices.manage',
        'update biometric device settings'  => 'biometric.devices.manage',
        'start device enrollment'           => 'biometric.fingerprints.enroll',
        'view biometric scans'              => 'biometric.devices.view',
        'view biometric offline pending'    => 'biometric.devices.view',
        'view unknown fingers'              => 'biometric.devices.view',

        // --- AI & Marketing ---
        'view ai assistant insights'    => 'ai.assistant.view',
        'chat with ai'                  => 'ai.assistant.view',
        'chat with ai assistant'        => 'ai.assistant.view',
        'chat with ai agent'            => 'ai.assistant.view',

        // --- Banking & Reconciliation Aliases ---
        'view bank accounts'            => 'banking.accounts.view',
        'manage bank accounts'          => 'banking.accounts.manage',
        'view bank statements'          => 'banking.reconciliation.view',
        'upload bank statements'        => 'banking.statements.upload',
        'reconcile bank accounts'       => 'banking.reconciliation.manage',
        'manage cash closings'          => 'banking.cash_closing.manage',
        'approve cash closings'         => 'banking.cash_closing.approve',
        'view reconciliation rules'     => 'banking.rules.view',
        'manage reconciliation rules'   => 'banking.rules.manage',

        // --- Cash Drawer Aliases ---
        'view cash drawers'             => 'finance.cash_drawer.view',
        'create cash drawers'           => 'finance.cash_drawer.create',
        'open cash drawer'              => 'finance.cash_drawer.open',
        'close cash drawer'             => 'finance.cash_drawer.close',
        'cash in'                       => 'finance.cash_drawer.cash_in',
        'cash out'                      => 'finance.cash_drawer.cash_out',
        'transfer cash'                 => 'finance.cash_drawer.transfer',
        'adjust cash drawer'            => 'finance.cash_drawer.adjust',
        'approve cash discrepancies'    => 'finance.cash_drawer.approve',
        'view cash drawer reports'      => 'finance.cash_drawer.report',
        'manage cash drawers'           => 'finance.cash_drawer.manage',

        // --- Multi-Tenant Access ---
        'view tenant context'           => 'tenant.context.view',
        'switch tenant context'         => 'tenant.context.switch',
        'global tenant access'          => 'tenant.context.global',
        'view tenant company'           => 'tenant.company.view',
        'view tenant branch'            => 'tenant.branch.view',
        'company scope'                 => 'tenant.context.company',
    ];

    /**
     * Resolves any permission key (legacy alias or canonical key) into its canonical representation.
     */
    public static function canonicalKey(string $permission): string
    {
        $normalized = trim(strtolower($permission));
        if (isset(self::CATALOG[$normalized])) {
            return $normalized;
        }

        return self::$aliasMap[$normalized] ?? $normalized;
    }

    /**
     * Checks if a key is a valid registered canonical key.
     */
    public static function isCanonical(string $permission): bool
    {
        return isset(self::CATALOG[trim(strtolower($permission))]);
    }

    /**
     * Returns all known aliases for a given canonical key (including the canonical key itself).
     *
     * @return array<int, string>
     */
    public static function aliasesFor(string $canonicalKey): array
    {
        $canonical = self::canonicalKey($canonicalKey);
        $aliases = [$canonical];

        foreach (self::$aliasMap as $alias => $target) {
            if ($target === $canonical && !in_array($alias, $aliases, true)) {
                $aliases[] = $alias;
            }
        }

        return $aliases;
    }

    /**
     * Expands a list of permissions with all their valid aliases.
     *
     * @param array<int, string> $permissions
     * @return array<int, string>
     */
    public static function expandWithAliases(array $permissions): array
    {
        $expanded = [];
        foreach ($permissions as $p) {
            foreach (self::aliasesFor($p) as $alias) {
                $expanded[$alias] = true;
            }
        }

        return array_keys($expanded);
    }

    /**
     * Returns the full catalog grouped by module.
     *
     * @return array<string, array<int, array{key: string, label: string, description: string}>>
     */
    public static function getGroupedCatalog(): array
    {
        $grouped = [];
        foreach (self::CATALOG as $key => $meta) {
            $group = $meta['group'];
            if (!isset($grouped[$group])) {
                $grouped[$group] = [];
            }
            $grouped[$group][] = [
                'key'         => $key,
                'label'       => $meta['label'],
                'description' => $meta['description'],
            ];
        }

        return $grouped;
    }
}
