@echo off
chcp 65001 >nul
title Сборка архива 1C:E-Com Academy для Amvera
cd /d "%~dp0"
python build-amvera-zip.py
pause
