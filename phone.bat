@echo off
cd /d "%~dp0"
rem For a phone on the same Wi-Fi. Windows may ask to allow Python in private networks.
set /p address=Wi-Fi address of this computer (ipconfig shows it as IPv4 Address): 
py serve.py --host %address% --port 8791 --no-browser || python serve.py --host %address% --port 8791 --no-browser
pause
