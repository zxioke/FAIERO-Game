@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

REM FIERO launcher (Windows)
REM Double-click to install dependencies if needed and start the server.

title FIERO launcher

echo ======================================
echo   FIERO launcher
echo ======================================
echo.

REM Switch to the directory this script lives in
cd /d "%~dp0"

REM Check that Node.js is installed
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo Error: Node.js not found.
    echo Install Node.js first: https://nodejs.org/
    echo.
    pause
    exit /b 1
)

REM Show version info
for /f "tokens=*" %%i in ('node -v') do set NODE_VERSION=%%i
for /f "tokens=*" %%i in ('npm -v') do set NPM_VERSION=%%i

echo Node.js version: %NODE_VERSION%
echo npm version:     %NPM_VERSION%
echo.

REM Install dependencies if node_modules is missing
if not exist "node_modules" (
    echo node_modules not found. Installing dependencies...
    echo.
    call npm install

    if !errorlevel! neq 0 (
        echo.
        echo Dependency installation failed.
        pause
        exit /b 1
    )

    echo.
    echo Dependencies installed.
) else (
    echo Dependencies already installed.
)

echo.
echo ======================================
echo   Starting server...
echo ======================================
echo.

call npm start

echo.
pause
