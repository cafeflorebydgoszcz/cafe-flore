@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -STA -File "%~dp0deploy-test.ps1"
set RESULT=%ERRORLEVEL%
echo.
if not "%RESULT%"=="0" echo Aktualizacja zatrzymana. Nie zamykaj okna przed przeczytaniem komunikatu.
pause
exit /b %RESULT%
