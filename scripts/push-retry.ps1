# ============================================================
#  push-retry.ps1  ——  Git 推送 + 自动重试
#
#  背景：本机到 github.com:443 的 TLS 握手有一定概率被重置，
#        单次 git push 经常「Failed to connect」，重试几次就能成功。
#        这个脚本会自动重试，并在失败时切换 hosts 里的备用 IP。
#
#  用法：
#    powershell -ExecutionPolicy Bypass -File push-retry.ps1                 # 只 push
#    powershell -ExecutionPolicy Bypass -File push-retry.ps1 -Message "提交说明"  # commit + push
# ============================================================

param(
  [string]$Repo = 'C:\Users\Administrator\Documents\deepseek-harness\default-workspace\suluo',
  [string]$Message,
  [string]$Branch = 'main',
  [int]$Retries = 8
)

$ErrorActionPreference = 'Continue'
$env:Path = $env:Path + ';D:\Git\cmd'

Set-Location $Repo

if (-not (Test-Path '.git')) { throw "$Repo 不是 git 仓库" }

# git 输出中文乱码时也看得懂
git config --local core.quotepath false | Out-Null

if ($Message) {
  git add -A
  git commit -m $Message
  Write-Host "已提交：$Message" -ForegroundColor Cyan
}

# 备用 IP：逐个替换 hosts 里的 github.com 再试
$AltIps = @('20.205.243.166', '20.27.177.113', '4.237.22.34', '140.82.116.4')

for ($i = 1; $i -le $Retries; $i++) {
  Write-Host "`n=== push 第 $i 次 ===" -ForegroundColor Cyan
  $out = & git push -u origin $Branch 2>&1 | Out-String
  if ($LASTEXITCODE -eq 0) {
    Write-Host $out.Trim()
    Write-Host "`n推送成功。" -ForegroundColor Green
    exit 0
  }
  Write-Host ($out.Trim() -split "`n" | Select-Object -Last 4) -ForegroundColor DarkYellow

  # 换备用 IP（需要管理员权限；失败就只是重试）
  $ip = $AltIps[($i - 1) % $AltIps.Count]
  try {
    $hosts = 'C:\Windows\System32\drivers\etc\hosts'
    $txt = Get-Content -LiteralPath $hosts -Raw -Encoding UTF8
    $new = [regex]::Replace($txt, '(?m)^\s*\d{1,3}(\.\d{1,3}){3}\s+github\.com\s*$', "$ip github.com")
    if ($new -ne $txt) {
      [System.IO.File]::WriteAllText($hosts, $new, (New-Object System.Text.UTF8Encoding($false)))
      ipconfig /flushdns | Out-Null
      Write-Host "已把 github.com 切到 $ip" -ForegroundColor DarkGray
    }
  } catch { }

  Start-Sleep -Seconds 3
}

Write-Host '多次重试仍失败：检查网络，或改用 SSH（见 README「推代码」一节的 443 端口写法）' -ForegroundColor Red
exit 1
