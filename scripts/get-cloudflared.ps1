# 多镜像轮换下载 cloudflared.exe（GitHub 直连不稳时的兜底）
$ErrorActionPreference = 'Continue'
$dir = 'C:\Users\Administrator\Documents\deepseek-harness\default-workspace\deploy'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$out = Join-Path $dir 'cloudflared.exe'
$log = Join-Path $dir 'dl.log'

function Log($m) { $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m; $line | Tee-Object -FilePath $log -Append }

$rel = 'cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
$urls = @(
  "https://github.com/$rel",
  "https://ghproxy.net/https://github.com/$rel",
  "https://gh-proxy.com/https://github.com/$rel",
  "https://ghfast.top/https://github.com/$rel",
  "https://mirror.ghproxy.com/https://github.com/$rel",
  "https://hub.gitmirror.com/https://github.com/$rel"
)

if (Test-Path $out) {
  $sz = (Get-Item $out).Length
  if ($sz -gt 20000000) { Log "already exists ($sz bytes), skip"; exit 0 }
  Log "existing file too small ($sz), re-download"
}

foreach ($round in 1..6) {
  foreach ($u in $urls) {
    Log "round $round -> $u"
    & curl.exe -L --max-time 240 --retry 1 --retry-delay 2 -o $out $u 2>&1 | Out-Null
    if ((Test-Path $out) -and (Get-Item $out).Length -gt 20000000) {
      Log "OK size=$((Get-Item $out).Length)"
      exit 0
    }
  }
  Start-Sleep -Seconds 3
}
Log "FAILED all mirrors"
exit 1
