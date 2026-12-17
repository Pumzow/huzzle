@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0.."

powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\tools\build-apk-from-aab.ps1"
set "HUZZLE_EXIT=%ERRORLEVEL%"

popd
if not "%HUZZLE_EXIT%"=="0" (
    echo.
    echo APK creation failed. Review the message above.
    pause
    exit /b %HUZZLE_EXIT%
)

echo.
pause
exit /b 0
