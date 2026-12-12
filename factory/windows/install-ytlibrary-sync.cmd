@echo off
title Pulse YouTube library (PC copy)
rem One tap on the PC: every 15 minutes, keep the PC's second copy of the factory's YouTube footage library
rem (windows\ytlibrary-sync.mjs): copy the Mac mini's kept videos over the direct cable into D:\pulse-data\ytlibrary
rem (at most 400 GB, never taking D: under 320 GB free) and send back any video the Mac asks for.
rem Safe to run again: it replaces the task and the script copy. Undo: schtasks /Delete /TN "Pulse YouTube library (PC copy)" /F
setlocal
rem The script copy lives on D:, not in %LOCALAPPDATA%: an agent's sandboxed session cannot write AppData for real,
rem so a task it installed there found no script (5 Dec 2026). D: is the same for every session.
set "DEST=D:\pulse-data\ytlibrary-job"
set "NODE=C:\Program Files\nodejs\node.exe"
set "HIDDEN=%USERPROFILE%\.hidden-launch\run-hidden.vbs"
if not exist "%NODE%" (echo Node.js is not at %NODE%. & goto :fail)
if not exist "%HIDDEN%" (echo The hidden launcher is not at %HIDDEN%. & goto :fail)
if not exist "%DEST%" mkdir "%DEST%"
copy /Y "%~dp0ytlibrary-sync.mjs" "%DEST%\ytlibrary-sync.mjs" >nul || goto :fail
schtasks /Create /F /TN "Pulse YouTube library (PC copy)" /SC MINUTE /MO 15 /TR "wscript.exe \"%HIDDEN%\" \"%NODE%\" \"%DEST%\ytlibrary-sync.mjs\"" >nul || goto :fail
echo Done: the PC now keeps its copy of the YouTube library every 15 minutes (log: D:\pulse-data\ytlibrary\sync.log).
exit /b 0
:fail
echo.
echo Something went wrong; nothing else was changed.
exit /b 1
