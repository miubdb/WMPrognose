@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title JANIQUIZITION aktualisieren
if not exist "runtime\node.exe" goto :unvollstaendig
if not exist "app\update.mjs" goto :unvollstaendig
"runtime\node.exe" --disable-warning=ExperimentalWarning "app\update.mjs" %1
echo.
pause
exit /b

:unvollstaendig
echo.
echo  FEHLER: Es fehlen Programmdateien. Bitte das ZIP zuerst vollstaendig entpacken
echo  ^(rechte Maustaste, "Alle extrahieren ..."^) und diese Datei im NEUEN Ordner starten.
echo.
pause
exit /b 1
