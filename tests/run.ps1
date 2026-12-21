# Run from a fresh PowerShell process after npm run build. No application DB access.
param([string]$Bin = 'C:/Program Files/PostgreSQL/16/bin')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$data = Join-Path $env:TEMP 'niramaya-qa-01a2943a'
if (!(Test-Path $data)) {
  [guid]::NewGuid().ToString() | Out-File -Encoding ascii -NoClobber "$data.pw"
  & "$Bin/initdb.exe" -D $data -U postgres -A scram-sha-256 --pwfile="$data.pw" -E UTF8 --locale=C
  if ($LASTEXITCODE) { throw 'Test cluster initialization failed' }
}
& "$Bin/pg_ctl.exe" -D $data -l "$data.log" -o "-p 55436 -h 127.0.0.1" start
if ($LASTEXITCODE) { throw 'Test cluster failed to start' }
$api = $web = $null
try {
  $env:PGPASSWORD = Get-Content "$data.pw"
  $db = 'test'+[guid]::NewGuid().ToString('N')
  & "$Bin/createdb.exe" -h 127.0.0.1 -p 55436 -U postgres $db
  if ($LASTEXITCODE) { throw 'Test database creation failed' }
  $env:DATABASE_URL = "postgresql://postgres:$env:PGPASSWORD@127.0.0.1:55436/$db"
  $env:DEMO_SEED_PASSWORD = 'Demo@12345'
  $env:PAYMENT_WEBHOOK_SECRET = [guid]::NewGuid().ToString()
  $env:API_HOST = '127.0.0.1'
  $env:API_PORT = '4410'
  $env:NCH_E2E = '1'
  $env:HOSPITAL_SETUP_SECRET=[guid]::NewGuid().ToString('N')
  $env:JWT_ACCESS_SECRET=[guid]::NewGuid().ToString('N')
  $env:AUTH_CODE_SECRET=[guid]::NewGuid().ToString('N')
  $env:RESEND_API_KEY=''
  $env:AUTH_FROM_EMAIL=''
  $env:NODE_ENV='test'
  $env:API_PREFIX = 'api/v1'
  $env:CORS_ORIGIN = 'http://127.0.0.1:3300'
  Set-Location apps/api
  ../../node_modules/.bin/prisma.cmd migrate deploy
  if ($LASTEXITCODE) { throw 'Migration failed' }
  & "$Bin/createdb.exe" -h 127.0.0.1 -p 55436 -U postgres -T $db ($db+'setup')
  if ($LASTEXITCODE) {throw 'Could not create setup test database'}
  $original=$env:DATABASE_URL
  $env:DATABASE_URL=$original+'setup'
  node ../../tests/setup.cjs
  if ($LASTEXITCODE) {throw 'Setup tests failed'}
  $env:DATABASE_URL=$original
  node -r ts-node/register/transpile-only prisma/seed.ts
  if ($LASTEXITCODE) { throw 'Seed failed' }
  Set-Location ../..
  $api = Start-Process node -ArgumentList 'dist/main.js' -WorkingDirectory apps/api -WindowStyle Hidden -PassThru -RedirectStandardOutput "$data.api" -RedirectStandardError "$data.err"
  $env:NODE_ENV='production'
  $web = Start-Process node -ArgumentList '../../node_modules/next/dist/bin/next start -p 3300 -H 127.0.0.1' -WorkingDirectory apps/web -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 12
  if ($api.HasExited -or $web.HasExited) { throw 'Test server exited. Check ports 4410 and 3300.' }
  $env:NODE_PATH = (Resolve-Path 'node_modules/nch-browser/node_modules').Path
  node tests/e2e.mjs
  if ($LASTEXITCODE) { Get-Content "$data.err" -Tail 12; throw 'E2E failed' }
} finally {
  if ($api -and !$api.HasExited) { $api.Kill() }
  if ($web -and !$web.HasExited) { $web.Kill() }
  & "$Bin/pg_ctl.exe" -D $data stop
}
