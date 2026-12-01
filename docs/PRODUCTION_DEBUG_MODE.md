# NixaERP Production Debug Mode & Diagnostics Guide

## 1. Two Separate Controls
1. **Laravel `APP_DEBUG` (`backend/.env`)**:
   - Must always remain `APP_DEBUG=false` when `APP_ENV=production`.
   - Never controlled by frontend toggles. If `APP_ENV=production` and `APP_DEBUG=true`, `/api/admin/debug/status` and `/api/admin/debug/health` raise a **CRITICAL** configuration warning.
2. **Production Diagnostics Mode (Database-Backed ON/OFF)**:
   - Managed from **System Monitoring → Production Diagnostics** (`GET /api/admin/debug/status`).
   - Supports permanent or temporary (`5m`, `15m`, `30m`, `1h`, or custom `1–1440m`) activation with server-side `expires_at` enforcement (works even if cron is delayed or after server restarts).
   - Captures sanitized backend exceptions, slow API requests, slow SQL query templates (without bindings), queue job failures, and deduplicated React frontend crashes.

## 2. Granular RBAC Permissions
- `debug.view`
- `debug.enable` *(Super Admin only)*
- `debug.disable` *(Super Admin only)*
- `debug.manage_settings` *(Super Admin only)*
- `debug.view_errors`
- `debug.view_details`
- `debug.export_logs`
- `debug.resolve_incidents`

## 3. API Endpoints
- `GET /api/admin/debug/status`
- `POST /api/admin/debug/enable`
- `POST /api/admin/debug/temporary-enable`
- `POST /api/admin/debug/disable`
- `PUT /api/admin/debug/settings`
- `GET /api/admin/debug/events`
- `GET /api/admin/debug/events/{id}`
- `POST /api/admin/debug/events/{id}/resolve`
- `POST /api/admin/debug/events/{id}/reopen`
- `GET /api/admin/debug/events-export`
- `GET /api/admin/debug/health`
- `POST /api/diagnostics/frontend-error` *(authenticated, throttled `20/min`)*

## 4. Production Deployment & Verification Commands
```powershell
cd c:\xampp\htdocs\RaptorERP\backend
php artisan migrate --force
php artisan db:seed --class=CanonicalPermissionsSeeder
php artisan optimize:clear
php artisan config:cache
php artisan route:cache
```
Ensure `APP_ENV=production` and `APP_DEBUG=false` in `backend/.env`, and run `php artisan schedule:run` every minute via cron / Task Scheduler for automatic expiration (`diagnostics-auto-expire`) and log retention pruning (`prune-diagnostics-events`).
