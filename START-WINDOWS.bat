@echo off
echo ================================================
echo   CRM Canvas — Starting All Servers
echo ================================================
echo.

REM Check Node.js
node --version >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
  echo ERROR: Node.js is not installed!
  echo Please install from https://nodejs.org
  pause
  exit /b 1
)

REM Install dependencies if needed
IF NOT EXIST "server\node_modules" (
  echo Installing dependencies...
  cd server
  npm install
  cd ..
  echo.
)

echo Starting backend server on port 3001...
start "CRM Canvas - Backend" cmd /k "cd server && node server.js"

timeout /t 2 /nobreak >nul

echo Opening portals in your browser...
timeout /t 1 /nobreak >nul
start "" "http://localhost:3002"
timeout /t 1 /nobreak >nul
start "" "http://localhost:3003"
timeout /t 1 /nobreak >nul
start "" "http://localhost:3004"

echo.
echo ================================================
echo  All portals launched!
echo  Service Portal  → http://localhost:3002
echo  Sales Portal    → http://localhost:3003
echo  Admin Portal    → http://localhost:3004
echo ================================================
echo.
echo TIP: Open each portal in a separate browser window
echo      or use different browsers to see real-time sync!
echo.
pause
