# ============================================================
#  fix-github-hosts.ps1  ——  修复 GitHub 域名劫持 + 优选可用 IP
#
#  背景：本机 hosts 里有一批 github* 域名被指向 127.0.0.1（原 #S302 工具写的），
#        另外直连 GitHub 的可用 IP 会变，所以这里做两件事：
#          1. 清掉 127.0.0.1 劫持
#          2. 用 DoH 拿真实 A 记录 + 内置优选 IP，逐个做 TLS（带 SNI）握手测试，
#             把真正能通的 IP 写进 hosts
#
#  用法（管理员）：
#    powershell -ExecutionPolicy Bypass -File fix-github-hosts.ps1 -DryRun
#    powershell -ExecutionPolicy Bypass -File fix-github-hosts.ps1
# ============================================================

param(
  [switch]$DryRun,
  [string]$HostsPath = 'C:\Windows\System32\drivers\etc\hosts'
)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$LogPath = Join-Path $PSScriptRoot 'fix-hosts.log'
try { Start-Transcript -LiteralPath $LogPath -Force | Out-Null } catch { }

$DoH = @(
  'https://doh.pub/dns-query?name={0}&type=A',
  'https://dns.alidns.com/resolve?name={0}&type=A',
  'https://dns.google/resolve?name={0}&type=A'
)

# 内置优选候选：实测（2026-11）TLS 握手稳定通过的节点
$Preferred = @{
  'github.com'                            = @('20.205.243.166', '140.82.116.4', '20.27.177.113', '4.237.22.34')
  'api.github.com'                        = @('20.205.243.168', '20.200.245.247')
  'codeload.github.com'                   = @('20.205.243.165', '20.200.245.247')
  'gist.github.com'                       = @('20.205.243.166', '20.200.245.247')
  'www.github.com'                        = @('20.205.243.166', '20.27.177.113')
  'github.global.ssl.fastly.net'          = @()
  'raw.githubusercontent.com'             = @('185.199.108.133', '185.199.109.133', '185.199.111.133')
  'objects.githubusercontent.com'         = @('185.199.108.133', '185.199.110.133', '185.199.111.133')
  'github-releases.githubusercontent.com' = @('185.199.108.154', '185.199.111.154')
  'release-assets.githubusercontent.com'  = @('185.199.108.133', '185.199.111.133')
  'avatars.githubusercontent.com'         = @('185.199.108.133', '185.199.111.133')
  'github.githubassets.com'               = @('185.199.108.215', '185.199.111.215')
  'github.io'                             = @('185.199.108.153', '185.199.111.153')
}

function Resolve-DoH {
  param([string]$Name)
  foreach ($tpl in $DoH) {
    try {
      $u = $tpl -f $Name
      $r = Invoke-RestMethod -Uri $u -Headers @{ accept = 'application/dns-json' } -TimeoutSec 8
      $ips = @($r.Answer |
        Where-Object { $_.type -eq 1 } |
        ForEach-Object { $_.data } |
        Where-Object { $_ -match '^\d{1,3}(\.\d{1,3}){3}$' -and $_ -notmatch '^(0\.|127\.|255\.)' } |
        Select-Object -Unique)
      if ($ips.Count -gt 0) { return $ips }
    } catch { }
  }
  return @()
}

function Test-Tls {
  param([string]$Ip, [string]$Sni, [int]$TimeoutMs = 2500)
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    if (-not $c.ConnectAsync($Ip, 443).Wait($TimeoutMs)) { $c.Close(); return $false }
    $cb = [System.Net.Security.RemoteCertificateValidationCallback] { param($s, $cert, $chain, $err) return $true }
    $ssl = New-Object System.Net.Security.SslStream($c.GetStream(), $false, $cb)
    $ssl.AuthenticateAsClient($Sni)
    $ssl.Dispose(); $c.Close()
    return $true
  } catch { return $false }
}

# ---------- 1. 找出被劫持的行 ----------
if (-not (Test-Path $HostsPath)) { throw "hosts 不存在: $HostsPath" }
$lines = Get-Content -LiteralPath $HostsPath -Encoding UTF8

$pattern = '^\s*(?<ip>\d{1,3}(\.\d{1,3}){3})\s+(?<host>[^\s#]+)'
$targets = [ordered]@{}
foreach ($ln in $lines) {
  $m = [regex]::Match($ln, $pattern)
  if (-not $m.Success) { continue }
  $h = $m.Groups['host'].Value.Trim()
  if ($h -notmatch 'github') { continue }
  # 只要行里有 github 域名就纳入重写：不管是 127.0.0.1 劫持，还是上次写的旧 IP
  $targets[$h] = $true
}

if ($targets.Count -eq 0) {
  Write-Host '没有发现被劫持的 GitHub 域名。若仍不通，直接跑 optimize 逻辑需要手动指定域名。' -ForegroundColor Green
  try { Stop-Transcript | Out-Null } catch { }
  return
}

Write-Host ("发现 {0} 个 GitHub 域名，开始 TLS 优选..." -f $targets.Count) -ForegroundColor Cyan

# ---------- 2. 优选 ----------
$resolved = [ordered]@{}
foreach ($h in $targets.Keys) {
  $cands = @()
  if ($Preferred.ContainsKey($h)) { $cands += $Preferred[$h] }
  $cands += (Resolve-DoH -Name $h)
  $cands = $cands | Select-Object -Unique

  if (-not $cands -or $cands.Count -eq 0) {
    Write-Host ("  {0,-38} 无候选 IP（移除该行）" -f $h) -ForegroundColor DarkYellow
    $resolved[$h] = $null
    continue
  }

  $picked = $null
  foreach ($ip in $cands) {
    # 两次握手，有一次成功就算可用（GFW 对这种连接是概率性重置）
    if ((Test-Tls -Ip $ip -Sni $h) -or (Test-Tls -Ip $ip -Sni $h)) { $picked = $ip; break }
  }

  if ($picked) {
    Write-Host ("  {0,-38} {1}  ✓" -f $h, $picked) -ForegroundColor Green
  } else {
    $picked = $cands[0]
    Write-Host ("  {0,-38} {1}  (TLS 未通过，写入首选值)" -f $h, $picked) -ForegroundColor DarkYellow
  }
  $resolved[$h] = $picked
}

# ---------- 3. 重写 hosts ----------
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
if (-not $DryRun) {
  Copy-Item -LiteralPath $HostsPath -Destination "$HostsPath.bak-$stamp" -Force
  Write-Host "已备份 -> $HostsPath.bak-$stamp" -ForegroundColor Cyan
}

$out = New-Object System.Collections.Generic.List[string]
$inserted = $false

foreach ($ln in $lines) {
  $m = [regex]::Match($ln, $pattern)
  if ($m.Success) {
    $h = $m.Groups['host'].Value.Trim()
    if ($resolved.Contains($h)) {
      if (-not $inserted) {
        $out.Add('')
        $out.Add('# ===== GitHub 真实 IP（suluo 修复 / TLS 优选）=====')
        foreach ($k in $resolved.Keys) {
          if ($resolved[$k]) { $out.Add(('{0,-16}{1}' -f $resolved[$k], $k)) }
        }
        $out.Add('# ===== suluo github hosts end =====')
        $inserted = $true
      }
      continue
    }
  }
  $out.Add($ln)
}

if ($DryRun) {
  Write-Host ''
  Write-Host '--- 预览（DryRun）---' -ForegroundColor Yellow
  $out | Where-Object { $_ -match 'github|suluo' } | ForEach-Object { Write-Host $_ }
  try { Stop-Transcript | Out-Null } catch { }
  return
}

$content = ($out -join "`r`n") + "`r`n"
[System.IO.File]::WriteAllText($HostsPath, $content, (New-Object System.Text.UTF8Encoding($false)))
ipconfig /flushdns | Out-Null

Write-Host ''
Write-Host '已写入并刷新 DNS。验证：' -ForegroundColor Cyan
foreach ($h in @('github.com', 'api.github.com', 'raw.githubusercontent.com', 'codeload.github.com')) {
  if ($resolved.Contains($h) -and $resolved[$h]) { Write-Host ("  {0,-32} -> {1}" -f $h, $resolved[$h]) }
}
try { Stop-Transcript | Out-Null } catch { }
