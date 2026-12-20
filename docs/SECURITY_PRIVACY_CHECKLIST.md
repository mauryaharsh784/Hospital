# Security & Privacy Checklist — Niramaya Care Hospital OS

## Implemented Controls

- [x] Password hashing via `bcryptjs` (salt rounds: 10)
- [x] Short-lived JWT access tokens + rotating hashed `RefreshToken` table
- [x] Backend-enforced RBAC (`JwtAuthGuard` + `PermissionsGuard` across all modules)
- [x] Horizontal ownership enforcement (patients access only own records; drafts filtered from portal)
- [x] Audit logs on login, patient record view/create, token changes, Rx approval, admission/discharge, refunds, and manual attendance corrections
- [x] Zero PHI on public waiting-room TV (`/queue-display`) & live token API (`/public/queue`)
- [x] Opaque random reference tokens for Patient QR cards (`qrRefToken`)
- [x] Dynamic HMAC-SHA256 rotating QR attendance challenge (30s TTL) + atomic replay prevention
- [x] Atomic DB conditional updates preventing double bed allocation & negative pharmacy stock
- [x] Exact integer minor units (`paise`) + `idempotencyKey` + HMAC webhook verification for payments
- [x] Helmet security headers, strict CORS origin, ValidationPipe whitelisting, rate limiting (`@nestjs/throttler`)
- [x] Clinical safety boundaries: AI draft helper labeled `DRAFT` (never auto-diagnoses/prescribes); Drug Interaction DB explicitly displays `NOT_CONNECTED` until integrated
- [x] Synthetic demo data flagged `isSyntheticDemo: true`

## Pre-Production Requirements (Pending Real Deployment)

- [ ] Replace all secrets in `.env` with 64-byte CSPRNG values from a secret manager (Vault/KMS)
- [ ] Enforce TLS 1.3 via reverse proxy (Nginx/Caddy/ALB) with HSTS
- [ ] Enable TOTP MFA enrollment UI for `CHIEF_DOCTOR_OWNER`, `DOCTOR`, `ACCOUNTANT`, `HR_MANAGER`
- [ ] Move refresh tokens from `localStorage` to `HttpOnly; Secure; SameSite=Strict` cookies with CSRF token
- [ ] Perform independent penetration test & India DPDP Act 2023 / DISHA legal compliance review
- [ ] Run automated dependency audit (`npm audit`) & SAST/DAST in CI
- [ ] Integrate verified clinical drug-interaction database & ABDM/ABHA only after formal authorization
