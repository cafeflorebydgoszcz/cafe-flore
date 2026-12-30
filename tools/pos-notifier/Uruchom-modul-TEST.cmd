@echo off
setlocal
set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo Brak kompilatora .NET Framework. Nic nie instalowano.
  pause
  exit /b 1
)
set "TARGET=%LOCALAPPDATA%\CafeFlore-Pos-Test"
if not exist "%TARGET%" (
  mkdir "%TARGET%" || goto fail
)
set "TEMP_EXE=%TARGET%\FlorePosNotifier-%RANDOM%-%RANDOM%.exe"
"%CSC%" /nologo /target:winexe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Security.dll /out:"%TEMP_EXE%" "%~dp0FlorePosNotifier.cs"
if errorlevel 1 goto fail
start "" /wait "%TEMP_EXE%" --self-test
if errorlevel 1 goto fail
move /y "%TEMP_EXE%" "%TARGET%\FlorePosNotifier.exe" >nul
if errorlevel 1 goto fail
start "" "%TARGET%\FlorePosNotifier.exe"
echo Modul TEST zostal uruchomiony. Poszukaj ikony w zasobniku systemowym obok zegara.
pause
exit /b 0
:fail
echo Nie udalo sie przygotowac modulu. Zamknij poprzednia wersje modulu przed proba aktualizacji. Nie zmieniaj zabezpieczen Windows.
if defined TEMP_EXE if exist "%TEMP_EXE%" del /q "%TEMP_EXE%"
pause
exit /b 1
