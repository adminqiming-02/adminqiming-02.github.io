# ============================================================
#  tunnel-setup.ps1  ——  Cloudflare Tunnel 一次性配置
#
#  做的事：
#    1. cloudflared tunnel login         （浏览器授权，一次）
#    2. cloudflared tunnel create suluo  （拿 UUID + credentials json）
#    3. cloudflared tunnel route dns     （api / s302 两条 CNAME 自动建好）
#    4. 用真实 UUID 重写 config.yml
#    5. 可选：装成 Windows 服务，开机自启
#
#  用法（管理员）：
#    powershell -ExecutionPolicy Bypass -File tunnel-setup.ps1
#    powershell -ExecutionPolicy Bypass -File tunnel-setup.ps1 -InstallService
# ============================================================

param(
  [string]$TunnelName = 'suluo',
  [string]$DeployDir = 'C:\Users\Administrator\Documents\deepseek-harness\default-workspace\deploy',
  [string[]]$Hostnames = @('api.xn--69wu37b.top', 's302.xn--69wu37b.top'),
  [switch]$InstallService
)

$ErrorActionPreference = 'Stop'
$cfHome = Join-Path $env:USERPROFILE '.cloudflared'

# cloudflared 优先用 PATH 里的（winget / MSI 安装），没有就用 deploy 目录下的副本
$cf = $null
$cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($cmd) { $cf = $cmd.Source }
if (-not $cf -or -not (Test-Path $cf)) {
  $fallback = Join-Path $DeployDir 'cloudflared.exe'
  if (Test-Path $fallback) { $cf = $fallback }
}
if (-not $cf) { throw '找不到 cloudflared —— 跑 scripts\get-cloudflared.ps1 或 winget install Cloudflare.cloudflared' }

$cfg = Join-Path $DeployDir 'config.yml'
$log = Join-Path $DeployDir 'setup.log'

function Log($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  Write-Host $line
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
}

if (-not (Test-Path $cf)) { throw "找不到 $cf —— 先跑 scripts\get-cloudflared.ps1" }
Log "cloudflared: $(& $cf --version 2>&1)"

New-Item -ItemType Directory -Force -Path $cfHome | Out-Null

# ---------- 1. login ----------
$cert = Join-Path $cfHome 'cert.pem'
if (-not (Test-Path $cert)) {
  Log '开始 tunnel login，会在浏览器打开授权页；点 Authorize 后回到这里'
  & $cf tunnel login
  if (-not (Test-Path $cert)) { throw 'login 未完成（没拿到 cert.pem）' }
  Log 'login 完成，cert.pem 已写入'
} else {
  Log 'cert.pem 已存在，跳过 login'
}

# ---------- 2. create ----------
$listOut = & $cf tunnel list --output json 2>$null | Out-String
$exists = $false
try {
  $tunnels = $listOut | ConvertFrom-Json
  if ($tunnels | Where-Object { $_.name -eq $TunnelName }) { $exists = $true }
} catch { }

if (-not $exists) {
  Log "创建 tunnel: $TunnelName"
  & $cf tunnel create $TunnelName
} else {
  Log "tunnel $TunnelName 已存在"
}

$listOut = & $cf tunnel list --output json | Out-String
$tunnels = $listOut | ConvertFrom-Json
$tun = $tunnels | Where-Object { $_.name -eq $TunnelName } | Select-Object -First 1
if (-not $tun) { throw '没找到刚创建的 tunnel' }
$uuid = $tun.id
Log "tunnel UUID = $uuid"

# credentials 文件名就是 UUID.json
$cred = Join-Path $cfHome "$uuid.json"
if (-not (Test-Path $cred)) {
  Log "警告：$cred 不存在，cloudflared create 通常会生成它；若缺失请重新 create"
}

# ---------- 3. DNS 路由 ----------
foreach ($h in $Hostnames) {
  Log "绑定 $h -> tunnel"
  & $cf tunnel route dns $TunnelName $h
}

# ---------- 4. 重写 config.yml ----------
$yaml = Get-Content -LiteralPath $cfg -Raw
$yaml = $yaml -replace 'TUNNEL_UUID', $uuid
[System.IO.File]::WriteAllText($cfg, $yaml, (New-Object System.Text.UTF8Encoding($false)))
Log "config.yml 已写入真实 UUID"

# ---------- 5. 服务 ----------
if ($InstallService) {
  Log '安装为 Windows 服务（开机自启）'
  & $cf service install --config $cfg
  Start-Service cloudflared
  Log 'cloudflared 服务已启动'
} else {
  Log '下一步（前台试跑）：'
  Log "  & `"$cf`" tunnel --config `"$cfg`" run"
}

Log '完成。本地服务需同时在线：8848 (app.py) + 8849 (s302.py)'
