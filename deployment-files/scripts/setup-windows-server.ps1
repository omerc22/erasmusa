#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Configures AWS Windows Server for erasmusa (Standard Ports 80 & 443 ONLY).
  - Opens Windows Firewall TCP 80 and 443 (does NOT expose 3000 or 4000).
  - Installs production dependencies for API in C:\erasmus\api.
  - Starts/reloads PM2 service for erasmusa-api on 127.0.0.1:4000.
  - Validates Caddyfile at C:\erasmusa\caddy\Caddyfile.
#>

$ErrorActionPreference = 'Stop'
$BaseDir = 'C:\erasmusa'

Write-Host '=== 1. Configuring Windows Firewall (Ports 80 & 443 ONLY) ===' -ForegroundColor Cyan
$rules = @(
  @{ Name = 'erasmusa HTTP (80)'; Port = 80 },
  @{ Name = 'erasmusa HTTPS (443)'; Port = 443 }
)

foreach ($rule in $rules) {
  $existing = Get-NetFirewallRule -DisplayName $rule.Name -ErrorAction SilentlyContinue
  if ($null -eq $existing) {
    New-NetFirewallRule `
      -DisplayName $rule.Name `
      -Direction Inbound `
      -Protocol TCP `
      -LocalPort $rule.Port `
      -Action Allow | Out-Null
    Write-Host "Created firewall rule: $($rule.Name)"
  } else {
    Write-Host "Firewall rule already exists: $($rule.Name)"
  }
}

Write-Host '=== 2. Checking API .env & Installing Production Dependencies ===' -ForegroundColor Cyan
$ApiRoot = Join-Path $BaseDir 'api'
$ApiEnv = Join-Path $ApiRoot 'apps\api\.env'
if (-not (Test-Path $ApiEnv)) {
  Write-Warning "Missing $ApiEnv. Copy .env.production.example to .env and fill in production secrets before starting."
}

Push-Location $ApiRoot
try {
  if (Get-Command pnpm -ErrorAction SilentlyContinue) {
    pnpm install --prod --no-frozen-lockfile
  } else {
    throw 'pnpm is not installed. Run: corepack enable; corepack prepare pnpm@10.24.0 --activate'
  }
} finally {
  Pop-Location
}

Write-Host '=== 3. Starting PM2 API Service (127.0.0.1:4000) ===' -ForegroundColor Cyan
$Pm2Config = Join-Path $BaseDir 'pm2\ecosystem.config.cjs'
if (Get-Command pm2 -ErrorAction SilentlyContinue) {
  pm2 startOrReload $Pm2Config --update-env
  pm2 save
} else {
  throw 'pm2 is not installed. Run: npm install -g pm2 pm2-windows-startup'
}

Write-Host '=== 4. Validating Caddyfile ===' -ForegroundColor Cyan
$Caddyfile = Join-Path $BaseDir 'caddy\Caddyfile'
if (Get-Command caddy -ErrorAction SilentlyContinue) {
  caddy validate --config $Caddyfile
  Write-Host 'Caddyfile validation passed.' -ForegroundColor Green
} else {
  Write-Warning 'caddy.exe not found in PATH. Install Caddy and register it as a Windows Service pointing to C:\erasmusa\caddy\Caddyfile.'
}

Write-Host '=== Setup Complete ===' -ForegroundColor Green
