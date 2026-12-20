@echo off
chcp 65001 >nul
title 1C:E-Com Academy — ПК + Телефон (Wi-Fi)
cd /d "%~dp0"

if not exist "web\dist\index.html" (
    echo [1C:E-Com Academy] Собираю веб-интерфейс...
    pushd web
    if not exist "node_modules" call npm install
    call npm run build
    popd
)

echo [1C:E-Com Academy] Запускаю сервер на http://127.0.0.1:8785 (доступен и по Wi-Fi с телефона)...
python server.py --host 0.0.0.0 --port 8785 --open
pause
