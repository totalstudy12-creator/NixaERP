# NixaERP — Production Deployment & Rollout Checklist

Follow this checklist when deploying the refactored backend to your live production server.

---

## Pre-Deployment Verification (Local Dev Machine)
- [x] Run `git status` — Ensure no unintended files or local developer secrets are tracked.
- [x] Run `php artisan test` — Ensure 186/186 tests pass (0 failures).
- [x] Run `npm run build` in `frontend/` — Ensure Vite build passes with 0 errors.
- [x] Run `composer validate` — Confirm `composer.json` syntax is valid.
- [x] Run `composer dump-autoload` — Ensure 0 PSR-4 class skipping warnings.

---

## Live Server Production Deployment Steps

### Phase 1: Database & File Backup
Before pulling any changes, create a snapshot of your live MySQL database and environment:
```bash
# 1. Snapshot live database
mysqldump -u <db_user> -p <db_name> --single-transaction --quick --lock-tables=false > ~/backup_nixaerp_$(date +%Y%m%d_%H%M%S).sql

# 2. Backup production .env
cp /var/www/RaptorERP/backend/.env ~/env_backup_$(date +%Y%m%d_%H%M%S)
```

### Phase 2: Code Pull
```bash
cd /var/www/RaptorERP
git fetch origin main
git pull origin main
```

### Phase 3: Dependencies & Additive Migrations
In `backend/`:
```bash
# 1. Optimize Composer Autoload
composer install --no-dev --optimize-autoloader

# 2. Run additive migrations (creates idempotency_keys table and composite performance indexes)
php artisan migrate --force

# 3. Seed canonical permissions idempotently
php artisan db:seed --class=CanonicalPermissionsSeeder --force

# 4. Rebuild production caches
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan event:cache
```

### Phase 4: Frontend Assets (If Building on Server)
In `frontend/`:
```bash
npm ci --prefer-offline
npm run build
```

### Phase 5: Verification & Health Check
Verify that the live application responds normally:
```bash
# 1. Query the health status endpoint
curl -i https://<your-domain>/api/status

# Expected Response:
# HTTP/1.1 200 OK
# Content-Type: application/json
# {"status":"ok","service":"Business OS API","database":"connected"}

# 2. Inspect the latest Laravel logs for any anomalies
tail -n 50 /var/www/RaptorERP/backend/storage/logs/laravel.log
```

---

## Rollback Procedure (If Ever Required)
Because all database changes are strictly additive:
```bash
# To rollback the single migration:
php artisan migrate:rollback --step=1

# To restore the database snapshot:
mysql -u <db_user> -p <db_name> < ~/backup_nixaerp_<timestamp>.sql
```
