' ============================================================
'  run-tunnel-hidden.vbs  ——  静默启动 cloudflared tunnel
'
'  为什么不用 Windows 服务：
'    本机 cloudflared 服务（LocalSystem）启动即退出，Start-Service 报模糊错误，
'    改走「用户登录自启」更省事：无窗口、无 UAC、日志照写。
'
'  自启位置（已写入注册表）：
'    HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SuluoTunnel
' ============================================================

Option Explicit
Dim sh, cf, cfg, cmd
Set sh = CreateObject("WScript.Shell")

cf = "C:\Users\Administrator\Documents\deepseek-harness\default-workspace\deploy\cloudflared.exe"
cfg = "C:\Users\Administrator\.cloudflared\config.yml"

cmd = """" & cf & """ tunnel --config """ & cfg & """ run suluo"

' 0 = 隐藏窗口, False = 不等待
sh.Run cmd, 0, False
