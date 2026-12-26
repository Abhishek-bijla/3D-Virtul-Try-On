@echo off
cd /d "%~dp0"
rem Tries out a new version from the folder "staging" without touching the real one.
py serve.py --staging || python serve.py --staging
pause
