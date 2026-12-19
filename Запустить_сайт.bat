@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запуск сайта «Сетевой Экзамен» с локальной голосовой диктовкой (для Яндекс Браузера и др.)...
python server.py
pause
