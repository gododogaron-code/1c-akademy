@echo off
chcp 65001 >nul
title Открыть порт 8785 для телефона (Брандмауэр Windows)
echo Добавляю правило Брандмауэра Windows для входящего TCP 8785 (1C:E-Com Academy)...
echo Если появится запрос прав администратора — подтвердите.
powershell -Command "Start-Process netsh -ArgumentList 'advfirewall firewall add rule name=\"1C E-Com Academy (8785)\" dir=in action=allow protocol=TCP localport=8785 profile=private' -Verb RunAs"
echo Готово! Теперь телефон в той же Wi-Fi сети сможет открыть платформу по QR-коду.
pause
