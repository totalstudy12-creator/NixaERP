# NixaERP Repository Security Policy & Secret Rotation Guide

## 1. Git Security Rules
- **Never commit compiled Laravel caches**: `backend/bootstrap/cache/*.php` (`config.php`, `routes-v7.php`, `services.php`, `packages.php`), `backend/storage/framework/*`, and `backend/storage/logs/*` are strictly ignored via `.gitignore` and enforced by `.githooks/pre-commit`.
- **Never commit environment files**: Only `.env.example` templates with placeholder values may be committed. Real `.env`, `.env.local`, `.env.production`, and `.env.backup` files must remain local or in a secret manager.
- **Pre-commit protection**: Enable the repository hook once per clone:
  ```powershell
  git config core.hooksPath .githooks
  ```
- **CI/CD enforcement**: `.github/workflows/security-scan.yml` runs Gitleaks and checks tracked files on every push and pull request.

## 2. Environment Variable Policy
- All private credentials (`APP_KEY`, `DB_PASSWORD`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_PICKER_API_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) must be supplied exclusively via `.env` or server environment variables.
- Frontend `VITE_*` variables are bundled into client JavaScript and must **never** hold private API keys, OAuth secrets, or database credentials.
- Use `App\Services\EnvironmentSecurityValidator::validate([...])` to verify required variables without logging secret values.

## 3. Compromised Credential Rotation Checklist
If any credential is exposed in a commit or cache file (such as `GH013` on `backend/bootstrap/cache/config.php`), treat it as compromised and rotate immediately:
1. **Google OAuth Client ID & Client Secret**:
   - Open Google Cloud Console → **APIs & Services → Credentials**.
   - Create a new OAuth 2.0 Client ID (or reset/add new Client Secret) with authorized redirect URIs (`GOOGLE_REDIRECT_URI`, `GOOGLE_DRIVE_REDIRECT_URI`).
   - Update `.env` on local & production servers and run `php artisan optimize:clear && php artisan config:cache`.
   - Verify Google OAuth login & Google Drive Backup OAuth flow work end-to-end.
   - Delete/revoke the compromised OAuth secret/client in Google Cloud Console.
2. **GCP Service-Account API Key**:
   - Open Google Cloud Console → **APIs & Services → Credentials** (and **IAM & Admin → Service Accounts** if a JSON key was used).
   - Create a replacement restricted API key (restrict by API scope and IP/HTTP referrer) or new service-account key.
   - Update `GOOGLE_DRIVE_PICKER_API_KEY` / `GEMINI_API_KEY` / `GOOGLE_APPLICATION_CREDENTIALS` in `.env` and test.
   - Restrict and delete the exposed key in Google Cloud Console.

## 4. Safe Commit, Cache & Push Workflow
```powershell
# Before committing
git status
git diff --cached --name-only

# After deploying to production (regenerate runtime caches on server only, never commit them)
cd backend
php artisan optimize:clear
php artisan config:cache
php artisan route:cache
```

## 5. Emergency History Recovery
- Never use `git push --force` on shared `main` without team coordination.
- If a secret is staged or committed in an unpushed local commit:
  1. Create a local backup bundle (`git bundle create backup.bundle --all`).
  2. Remove the file from tracking (`git rm --cached <file>`) and rewrite only the unpushed commit(s).
  3. Re-scan with Gitleaks / pre-commit hook before running `git push origin main`.
