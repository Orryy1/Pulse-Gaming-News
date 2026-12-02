@echo off
rem The game library server the Mac mini reads footage and wiki art from (port 8793, relayed over the cable).
rem Started at logon by the "Pulse game library server" task (install-gamelib-serve.cmd). A second copy exits on the busy port.
setlocal
rem 2 Dec 2026: if a copy already answers on the port there is nothing to start, so exit 0; the busy-port exit 1
rem would make the PC watchdog report this task as failed while the service was fine.
curl.exe -s --noproxy "*" -o nul -m 5 http://127.0.0.1:8793/ && exit /b 0
set "GAME_LIBRARY_DIR=D:\pulse-data\library"
cd /d "%~dp0.."
if not exist "D:\pulse-data\logs" mkdir "D:\pulse-data\logs"
node --import tsx src/tools/gamelib.ts serve --port=8793 >> "D:\pulse-data\logs\gamelib-serve.log" 2>&1
