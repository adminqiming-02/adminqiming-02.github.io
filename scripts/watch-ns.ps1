# ============================================================
#  watch-ns.ps1  ——  盯着 NS 是否已切到 Cloudflare
#
#  用途：在阿里云控制台把 NS 改完之后，跑这个脚本轮询，
#        一检测到 Cloudflare 的 NS 就自动往下走（可选自动建 tunnel）。
#
#  用法：
#    powershell -ExecutionPolicy Bypass -File watch-ns.ps1
#    powershell -ExecutionPolicy Bypass -File watch-ns.ps1 -AutoSetup
# ============================================================

param(
  [string]$Domain = 'xn--69wu37b.top',
  [int]$IntervalSec = 60,
  [int]$TimeoutMin = 180,
  [switch]$AutoSetup
)

$ErrorActionPreference = 'Continue'

function Get-Ns {
  param([string]$Name)
  $result = @()
  # 只查公共解析器，避开本机 DNS 缓存
  foreach ($server in @('223.5.5.5', '119.29.29.29', '8.8.8.8')) {
    try {
      $r = Resolve-DnsName -Name $Name -Type NS -Server $server -ErrorAction Stop |
        Where-Object { $_.NameHost } | Select-Object -First 4 -ExpandProperty NameHost
      if ($r) { $result += $r }
    } catch { }
  }
  return $result | Select-Object -Unique
}

Write-Host "开始监控 $Domain 的 NS（每 $IntervalSec 秒一次，最多 $TimeoutMin 分钟）" -ForegroundColor Cyan
Write-Host "目标：出现 *.ns.cloudflare.com" -ForegroundColor DarkGray

$deadline = (Get-Date).AddMinutes($TimeoutMin)
while ((Get-Date) -lt $deadline) {
  $ns = Get-Ns -Name $Domain
  $stamp = Get-Date -Format 'HH:mm:ss'
  $cf = $ns | Where-Object { $_ -like '*ns.cloudflare.com' }
  Write-Host ("[{0}] {1}" -f $stamp, (($ns -join ', ') -replace '^$', '(无响应)'))

  if ($cf) {
    Write-Host ''
    Write-Host "已切到 Cloudflare：$($cf -join ', ')" -ForegroundColor Green
    if ($AutoSetup) {
      $setup = Join-Path $PSScriptRoot 'tunnel-setup.ps1'
      Write-Host "自动执行 $setup" -ForegroundColor Cyan
      & powershell -NoProfile -ExecutionPolicy Bypass -File $setup
    } else {
      Write-Host '下一步：powershell -ExecutionPolicy Bypass -File scripts\tunnel-setup.ps1' -ForegroundColor Yellow
    }
    return
  }
  Start-Sleep -Seconds $IntervalSec
}

Write-Host '超时还没看到 Cloudflare NS。检查阿里云「DNS 修改」是否已确认，或等 TTL 过期。' -ForegroundColor Red
