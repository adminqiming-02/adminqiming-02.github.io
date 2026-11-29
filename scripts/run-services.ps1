# ============================================================
#  run-services.ps1  —— 一键起/停两个本地服务
#
#    api.溯落.top   → 127.0.0.1:8848   server/app.py   （影视聚合解析）
#    s302.溯落.top  → 127.0.0.1:8849   server/s302.py  （Steam 302 跳转）
#
#  用法：
#    powershell -ExecutionPolicy Bypass -File run-services.ps1            # 启动
#    powershell -ExecutionPolicy Bypass -File run-services.ps1 -Stop      # 停止
#    powershell -ExecutionPolicy Bypass -File run-services.ps1 -Status    # 看状态
# ============================================================

param(
  [string]$ServerDir = 'C:\Users\Administrator\Documents\deepseek-harness\default-workspace\suluo\server',
  [string]$Python = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe',
  [switch]$Stop,
  [switch]$Status
)

$ErrorActionPreference = 'Continue'
$logs = Join-Path $env:TEMP 'suluo-services'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

$services = @(
  @{ Name = 'app';  Script = 'app.py';  Port = 8848; Desc = '影视聚合解析 API' },
  @{ Name = 's302'; Script = 's302.py'; Port = 8849; Desc = 'Steam 302 跳转' }
)

function Port-Listener($port) {
  Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
}

if ($Status) {
  foreach ($s in $services) {
    $l = Port-Listener $s.Port
    if ($l) {
      $proc = Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue
      "  {0,-6} :{1}  RUNNING  pid={2} ({3})" -f $s.Name, $s.Port, $l.OwningProcess, $proc.ProcessName
    } else {
      "  {0,-6} :{1}  STOPPED" -f $s.Name, $s.Port
    }
  }
  return
}

if ($Stop) {
  foreach ($s in $services) {
    $l = Port-Listener $s.Port
    if ($l) {
      Stop-Process -Id $l.OwningProcess -Force -ErrorAction SilentlyContinue
      "已停止 $($s.Name) (: $($s.Port))"
    } else { "$($s.Name) 本来就没在跑" }
  }
  return
}

if (-not (Test-Path $Python)) { throw "找不到 Python: $Python" }

foreach ($s in $services) {
  if (Port-Listener $s.Port) { "跳过 $($s.Name)，:$($s.Port) 已在监听"; continue }
  $out = Join-Path $logs "$($s.Name).out.log"
  $err = Join-Path $logs "$($s.Name).err.log"
  Start-Process -FilePath $Python -ArgumentList $s.Script -WorkingDirectory $ServerDir `
    -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden
  Start-Sleep -Milliseconds 1200
  if (Port-Listener $s.Port) { "启动 $($s.Name) (: $($s.Port)) — $($s.Desc)" }
  else { "启动失败 $($s.Name)，看日志：$err" }
}

""
"自检："
foreach ($s in $services) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$($s.Port)/health" -UseBasicParsing -TimeoutSec 6
    "  :{0}  {1}  {2}" -f $s.Port, [int]$r.StatusCode, $r.Content
  } catch { "  :{0}  ERR" -f $s.Port }
}
