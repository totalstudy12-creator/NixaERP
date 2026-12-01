# NixaERP Security Firewall, Rate Limiting & Search Engine De-indexing

## 1. Architecture Overview
- **Centralized Service**: `App\Services\IpSecurityService` manages IP normalization (IPv4, IPv6, CIDR), anti-spoofing client IP extraction, allowlist/blocklist evaluation, configurable rate limits, automated threat escalation, and event logging.
- **Middleware Stack** (`backend/bootstrap/app.php`):
  1. `AllowCors`
  2. `SecurityHeaders` (adds security headers + `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` on private ERP/API routes)
  3. `EnforceIpFirewall` (blocks any matched IP/CIDR across all API routes with HTTP `403` `IP_BLOCKED`)
  4. `EnforceRateLimits` (per-category configurable rate limits with `X-RateLimit-*` and `Retry-After` headers, HTTP `429`)
  5. `ApiMonitoringMiddleware` (feeds `401`/`403` signals into threat detection)
  6. `EnforceMaintenanceMode`

## 2. Database Schema
- `ip_access_rules`: Stores `ip_address`, `type` (`block`|`allow`), `block_scope` (`manual`|`auto`), `is_permanent`, `risk_score`, `hit_count`, `last_hit_at`, `expires_at`, `is_active`, `created_by`, `updated_by`, `unblocked_by`, `unblocked_at`, `unblock_reason`.
- `firewall_settings`: Persists global switches (`firewall_enabled`, `auto_block_enabled`, `rate_limiting_enabled`), threat thresholds, `rate_limits` JSON, `trusted_proxies`, and `log_retention_days`.
- `security_firewall_events`: High-volume audit log indexed by `(ip_address, created_at)` and `(event_type, created_at)`.

## 3. API Endpoints (`/api/security/*`)
| Endpoint | Method | Permission |
| :--- | :--- | :--- |
| `/api/security/dashboard` | GET | `security.view` |
| `/api/security/ip-rules` | GET | `security.view`, `security.firewall.manage` |
| `/api/security/ip-rules` | POST | `security.block_ip`, `security.manage_whitelist`, `security.firewall.manage` |
| `/api/security/ip-rules/{id}` | PUT | `security.block_ip`, `security.firewall.manage` |
| `/api/security/ip-rules/{id}/unblock` | POST | `security.unblock_ip`, `security.firewall.manage` |
| `/api/security/ip-rules/{id}` | DELETE | `security.unblock_ip`, `security.manage_whitelist`, `security.firewall.manage` |
| `/api/security/emergency-unblock` | POST | `security.unblock_ip`, `security.firewall.manage` |
| `/api/security/events` | GET | `security.view_audit_logs`, `security.view` |
| `/api/security/settings` | GET | `security.view`, `security.manage_settings`, `security.manage_rate_limits` |
| `/api/security/settings` | PUT | `security.manage_settings`, `security.manage_rate_limits` (Super Admin only) |
| `/api/security/export` | GET | `security.export_reports`, `security.view` |

## 4. Trusted Proxy Configuration (Production)
Set `TRUSTED_PROXIES` in `backend/.env` or configure **Trusted Reverse Proxies** in **Security Firewall → Rate Limits & Controls**:
- **Nginx / Apache local proxy**: `127.0.0.1,::1`
- **Cloudflare**: Add Cloudflare IPv4/IPv6 CIDR ranges.
Only requests arriving from a matching `REMOTE_ADDR` trusted proxy may supply `CF-Connecting-IP` or `X-Forwarded-For`; untrusted forwarding headers are ignored.

## 5. Google Search Engine De-indexing
- `robots.txt` and `backend/public/robots.txt` disallow all crawlers (`Disallow: /`).
- `frontend/index.html`, `index.html`, and `backend/public/index.html` include `<meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />`.
- `SecurityHeaders` sends `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` on private ERP and API responses while excluding intentionally public invoice links (`/api/public/invoices/*`, `/public/invoice/*`).
- **Google Search Console Removal**: Open **Google Search Console → Removals → New Request → Temporarily Remove URL** (select *Remove all URLs with this prefix* for private ERP paths), then trigger **Inspect URL → Request Indexing** if needed so Googlebot reads the `noindex` meta/header and drops cached pages permanently.
