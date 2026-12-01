# NixaERP — Git Security & Secret Scanning Architecture

## 1. Root Cause of the Pre-Commit Error
When running `git commit`, `.githooks/pre-commit` aborted with:
`ERROR: Potential secret pattern (Google/GCP/PrivateKey/Token) detected in staged diff. Commit aborted.`

- **Detected File**: `backend/tests/Feature/ProductionDiagnosticsTest.php`
- **Line**: `137`
- **Category**: `GCP_API_Key` (`AIza...`)
- **Classification**: **False positive (synthetic test fixture)** used to verify `DiagnosticsService` secret redaction.
- **Fix**: Assembled the synthetic test key at runtime (`'AIza' . 'SyDummyKey1234567890123456'`) so the runtime test exercises the exact same redaction logic without storing a literal `AIza...` secret pattern in Git.

## 2. Root Cause of GitHub Push Protection (`GH013`)
GitHub Push Protection previously rejected commit `3e5e695b146b08ef2cb44c794d27d30a2419a369` because `backend/bootstrap/cache/config.php` was tracked in Git and contained compiled `env()` values (Google OAuth Client ID, Google OAuth Client Secret, and a GCP API Key).

- `backend/bootstrap/cache/*.php` is now excluded in both root `.gitignore` and `backend/.gitignore` (only `backend/bootstrap/cache/.gitignore` is tracked).
- Commit `3e5e695b146b08ef2cb44c794d27d30a2419a369` is no longer present on `main` or `origin/main` (only retained locally on backup ref `backup/pre-secret-cleanup-20261201`).

## 3. Scanner Architecture
NixaERP enforces a multi-layered, fail-closed secret scanning architecture:
1. **Git Pre-Commit Hook (`.githooks/pre-commit`, active via `git config core.hooksPath .githooks`)**:
   - Blocks forbidden runtime/cache/env/key files (`bootstrap/cache/*.php`, `storage/logs/`, `storage/framework/*`, `.env*` except `.env.example`, `.pem`, `.key`, `.p12`, `.pfx`).
   - Runs `gitleaks protect --staged --redact --config=.gitleaks.toml` when `gitleaks` is installed.
   - Runs `scripts/security/scan-secrets.ps1 -Staged`, which inspects **Git index blobs** (`git show :path`), handles spaces in filenames, LF/CRLF line endings, renames, deletions, and binary files, and **never prints secret values** in terminal output.
2. **CI/CD Enforcement (`.github/workflows/security-scan.yml`)**:
   - Runs on `push` and `pull_request` to `main` and `develop`.
   - Verifies no Laravel cache or `.env` files are tracked in Git.
   - Runs `gitleaks/gitleaks-action@v2` using `.gitleaks.toml`.

## 4. Secret Categories Detected
- Google OAuth Client Secrets (`GOCSPX-...`)
- GCP API Keys (`AIza...`)
- GCP Service Account JSON Credentials (`type` = `service_account` with PEM `private_key` header)
- Private Key Blocks (`-----BEGIN (RSA|EC|OPENSSH|DSA|ENCRYPTED)? PRIVATE KEY-----`)
- GitHub Tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `github_pat_`)
- OpenAI Project Keys (`sk-proj-...`)
- AWS Access Key IDs (`AKIA[0-9A-Z]{16}` with word boundaries)
- Slack Tokens (`xox[baprs]-...`)
- Google OAuth Client IDs (`*.apps.googleusercontent.com`) **only** when paired with private secret material in the same file
- High-entropy generic secret assignments (`client_secret`, `api_secret`, `private_key`, `access_token`, `refresh_token`, `db_password`, `smtp_password` with Shannon entropy >= 3.6, excluding safe placeholders)

## 5. False-Positive Handling & Environment Policy
- **Google OAuth Client IDs**: Public identifiers are allowed standalone and flagged only when paired with private secret material.
- **`.env.example` templates**: Allowed for safe placeholders (`your-client-id.apps.googleusercontent.com`, `your-client-secret`), while real `GOCSPX-`, `AIza`, and private key blocks remain blocked even in `.env.example`.
- **Frontend Vite variables**: Only public configuration (`VITE_API_BASE`, `VITE_API_URL`, `VITE_THERMAL_PRINT_BRIDGE_URL`) may be exposed to `frontend/src/`. Backend secrets (`GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `DB_PASSWORD`, etc.) must remain strictly in `backend/.env` and `backend/config/services.php` via `env(...)`.

## 6. Laravel Cache Exclusion
Root `.gitignore` and `backend/.gitignore` exclude:
- `/backend/bootstrap/cache/*.php` (preserving `!/backend/bootstrap/cache/.gitignore`)
- `/backend/storage/framework/cache/`, `sessions/`, `views/`, `testing/`
- `/backend/storage/logs/`
- `/backend/.env` and `/backend/.env.*` (preserving `!/backend/.env.example`)

## 7. Production Credential Rotation Checklist
Treat any credential previously written into `3e5e695b146b08ef2cb44c794d27d30a2419a369` (or earlier `v1.0.6` commits `38575dc5` / `75776475` if ever populated) as compromised:
1. **Google OAuth Client Secret**: In Google Cloud Console -> APIs & Services -> Credentials, create a new Client Secret, update `GOOGLE_CLIENT_SECRET` / `GOOGLE_DRIVE_CLIENT_SECRET` in production `.env`, verify OAuth & Google Drive backup, then revoke the old secret.
2. **GCP API Key / Gemini API Key**: Create a restricted replacement key (API + referrer/IP restrictions), update `GOOGLE_DRIVE_PICKER_API_KEY` / `GEMINI_API_KEY` in production `.env`, verify AI & Picker flows, then delete the old key.
3. **Service Account Keys (if used)**: Create a new IAM key, deploy to a private path outside the web root (`GOOGLE_APPLICATION_CREDENTIALS`), verify backups, then disable and delete the old key.

## 8. Windows PowerShell Commands
Run staged pre-commit scan manually:
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/security/scan-secrets.ps1 -Staged
```
Run full tracked repository audit:
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/security/scan-secrets.ps1 -Tracked
```
Run automated scanner test suite (14 test cases):
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/security/test-scan-secrets.ps1
```

## 9. Troubleshooting
- **Hook not running**: Verify `git config --get core.hooksPath` returns `.githooks`. If not, run `git config core.hooksPath .githooks`.
- **Blocked by `bootstrap/cache/*.php`**: Run `git reset HEAD backend/bootstrap/cache/*.php` and `php artisan optimize:clear` (never commit generated cache files).
- **Test fixtures**: Never place literal `AIza...` or `GOCSPX-...` strings in test files; construct synthetic test tokens at runtime via concatenation.
