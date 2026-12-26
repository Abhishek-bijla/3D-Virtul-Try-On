@echo off
cd /d "%~dp0"
rem Goes back to the version before the last update. Run it again to undo that.
py serve.py --rollback || python serve.py --rollback
pause
