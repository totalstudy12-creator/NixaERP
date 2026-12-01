# NixaERP Maintenance Mode & Emergency Recovery Runbook

## 1. Operating Modes
- **Normal Mode (`normal`)**: Standard ERP operation governed by RBAC and tenant scoping.
- **Full Maintenance Mode (`full`)**: Blocks all protected ERP API endpoints with `HTTP 503` (`code: SYSTEM_MAINTENANCE`) and redirects non-bypass users to `/maintenance`.
- **Read-Only Maintenance Mode (`read_only`)**: Permits `GET`/`HEAD`/`OPTIONS` reads according to existing permissions and blocks all `POST`/`PUT`/`PATCH`/`DELETE` write requests with `HTTP 503` (`code: SYSTEM_READ_ONLY`).

## 2. Granular RBAC Permissions
- `system.maintenance.view`
- `system.maintenance.manage`
- `system.maintenance.enable`
- `system.maintenance.disable`
- `system.maintenance.schedule`
- `system.maintenance.manage_message`
- `system.maintenance.view_history`
- `system.maintenance.bypass`

## 3. Emergency CLI Recovery
If an administrator cannot reach Settings or needs immediate recovery from the server:

```powershell
cd c:\xampp\htdocs\RaptorERP\backend
php artisan system:maintenance:disable --force --reason="Emergency operator recovery"
```

If the cache backend is degraded or unreachable:
1. Run `php artisan cache:clear` (or restart Redis if configured).
2. `EnforceMaintenanceMode` and `MaintenanceService::getEffectiveState()` automatically fall back to the `maintenance_settings` table when cache reads fail—never failing open.
3. If `maintenance_settings` itself is unavailable due to a database outage, restore DB connectivity first; `php artisan system:maintenance:disable --force` preserves all business records and logs an `emergency_recovery` event once DB is reachable.

## 4. Scheduler Automation
`routes/console.php` runs `system:maintenance:sync` every minute (`Asia/Kolkata` timezone) to send advance notifications and transition scheduled windows. Even if cron is delayed, `MaintenanceService::getEffectiveState()` evaluates `scheduled_start_at` and `scheduled_end_at` in real time.
