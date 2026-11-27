@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer, then open this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules\pdf-lib\package.json" (
  call npm ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
powershell -NoProfile -Command "$inkleafUrl='http://127.0.0.1:4317'; try { $null=Invoke-RestMethod -Uri ($inkleafUrl+'/api/status') -TimeoutSec 2; Start-Process $inkleafUrl; exit 0 } catch { exit 1 }"
if not errorlevel 1 exit /b 0
start "" /b powershell -NoProfile -Command "$inkleafUrl='http://127.0.0.1:4317'; for ($inkleafTry=0; $inkleafTry -lt 20; $inkleafTry++) { try { $null=Invoke-RestMethod -Uri ($inkleafUrl+'/api/status') -TimeoutSec 1; Start-Process $inkleafUrl; exit } catch { Start-Sleep -Milliseconds 400 } }"
call npm start
if errorlevel 1 pause

