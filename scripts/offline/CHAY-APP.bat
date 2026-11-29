@echo off
rem Chay "In bang chuc danh" tren may khong co Internet. Dong cua so nay de tat.
title In bang chuc danh - dang chay (dong cua so nay de tat)
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
if not errorlevel 1 goto end

echo.
echo Khong chay duoc bang PowerShell. Dang thu bang Python...
where py >nul 2>nul
if %errorlevel%==0 goto usepy
where python >nul 2>nul
if %errorlevel%==0 goto usepython
echo.
echo Khong tim thay Python. Xem file HUONG-DAN-CAI-DAT.txt, muc "Neu khong chay duoc".
pause
goto end

:usepy
start "" "http://localhost:8731/"
py -m http.server 8731 --bind 127.0.0.1 --directory app
goto end

:usepython
start "" "http://localhost:8731/"
python -m http.server 8731 --bind 127.0.0.1 --directory app

:end
