@echo off
chcp 65001 >nul
title Push 1C:E-Com Academy -> GitHub
cd /d "%~dp0"
set "GIT=C:\Program Files\Git\cmd\git.exe"
if not exist "%GIT%" set "GIT=git"

echo Текущий remote origin:
"%GIT%" remote -v
echo.
echo Если ты создал пустой репозиторий https://github.com/gododogaron-code/1c-ecom-academy — просто нажми Enter.
echo Если адрес другой — вставь новую ссылку HTTPS и нажми Enter:
set /p CUSTOM_URL="URL (или Enter для текущего): "
if not "%CUSTOM_URL%"=="" (
    "%GIT%" remote set-url origin "%CUSTOM_URL%"
)

echo.
echo Отправляю ветку main на GitHub (при первом запуске откроется окно входа GitHub)...
"%GIT%" push -u origin main
echo.
pause
