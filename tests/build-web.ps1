$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$env:NCH_E2E = '1'
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:4410/api/v1'
$env:NEXT_PUBLIC_WS_URL = 'http://127.0.0.1:4410'
npm.cmd run build:web
exit $LASTEXITCODE
