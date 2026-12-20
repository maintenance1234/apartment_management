@echo off
title Niket preview
cd /d "%~dp0"

if not exist "serve.mjs" goto notextracted
if not exist "site\index.html" goto notextracted

rem 1) Node.js
node --version >nul 2>nul
if not errorlevel 1 (
  echo Starting the Niket preview with Node.js...
  node serve.mjs
  echo.
  echo The server stopped. If you saw an error above, copy it to Claude.
  pause
  goto :eof
)

rem 2) Python, via the py launcher or a real python install
set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python --version >nul 2>nul && set "PY=python"
if defined PY (
  if exist "firebase-config.json" copy /y "firebase-config.json" "site\firebase-config.json" >nul
  echo Starting the Niket preview with Python at http://localhost:4173/
  echo Keep this window open. Press Ctrl+C to stop.
  start "" "http://localhost:4173/"
  %PY% -m http.server 4173 --bind 127.0.0.1 --directory site
  echo.
  echo The server stopped. If you saw an error above, copy it to Claude.
  pause
  goto :eof
)

echo Node.js and Python were not found on this computer.
echo Opening Niket-preview.html directly instead (no server needed).
start "" "%~dp0Niket-preview.html"
pause
goto :eof

:notextracted
echo This file was run from inside the zip.
echo Right-click niket-preview.zip, choose "Extract All...", then run
echo start-preview.bat from the extracted folder.
echo Or simply double-click Niket-preview.html, which needs nothing installed.
pause
