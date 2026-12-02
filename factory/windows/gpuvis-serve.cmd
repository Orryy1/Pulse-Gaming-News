@echo off
rem The PC's GPU picture service the Mac mini asks for upscaled and extended stills (port 8799, relayed over the cable).
rem Every job takes a gpu turn from the PC orchestrator. Started at logon by the "Pulse GPU visuals service" task
rem (install-gpuvis-serve.cmd). A second copy exits on the busy port.
setlocal
rem 2 Dec 2026: if a copy already answers on the port there is nothing to start, so exit 0; the busy-port exit 1
rem made the PC watchdog report this task as failed every 15 minutes while the service was fine.
curl.exe -s --noproxy "*" -o nul -m 8 http://127.0.0.1:8799/health && exit /b 0
cd /d "%~dp0.."
if not exist "D:\pulse-data\logs" mkdir "D:\pulse-data\logs"
node --import tsx src/gpuvis/server.ts >> "D:\pulse-data\logs\gpuvis-serve.log" 2>&1
