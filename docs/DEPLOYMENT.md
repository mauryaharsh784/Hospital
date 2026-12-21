# Deployment & Operations Guide

**Multi-hospital revision** · See [hospital registration, isolation, audit and Windows setup](HOSPITALS.md). The earlier single-hospital setup applies to the legacy workspace. New owners use verified hospital registration.

## 1. Docker Compose (Recommended for Single Hospital)

```bash
cp .env.example .env
# Edit .env with strong unique secrets!
docker compose up -d --build
```

Services started:
- `web` → `http://localhost:3000`
- `api` → `http://localhost:4000/api/v1` (OpenAPI Swagger: `/api/v1/docs`)
- `postgres` → `localhost:5432`
- `redis` → `localhost:6379`
- `minio` → `http://localhost:9001` (S3-compatible document storage console)

## 2. Database Migration & Synthetic Demo Seed

```bash
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

## 3. Backup & Restore (PostgreSQL)

### Nightly Backup
```bash
docker exec niramaya_postgres pg_dump -U niramaya -Fc niramaya_hms > backup_$(date +%F).dump
```

### Restore Verification
```bash
docker exec -i niramaya_postgres pg_restore -U niramaya -d niramaya_hms --clean --if-exists < backup_YYYY-MM-DD.dump
```

Encrypt backups at rest (`gpg`/`age`), store off-site copies, and test restores monthly before production use.
