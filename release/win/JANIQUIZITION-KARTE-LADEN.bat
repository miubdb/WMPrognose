@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title JANIQUIZITION Offline-Karte laden
echo.
echo  OPTIONAL: Die Offline-Karte macht das Spiel "Wo zur Hoelle?" detailreicher.
echo  Ohne Karte funktioniert alles weiter - mit einer einfachen Laenderkarte.
echo.
echo  Dauer: je nach Internet 15 bis 40 Minuten, ca. 350 MB. Abbrechen ist erlaubt,
echo  ein erneuter Start setzt fort. Internetverbindung wird nur dafuer gebraucht.
echo.
if not exist "runtime\node.exe" ( echo  FEHLER: Programmdateien fehlen. Bitte erst das ZIP entpacken. & pause & exit /b 1 )
choice /C JN /M "Karte jetzt laden"
if errorlevel 2 exit /b 0
"runtime\node.exe" "app\karte-laden.mjs" --maxzoom 12
set CODE=%errorlevel%
echo.
if "%CODE%"=="0" goto :fertig
if "%CODE%"=="3" goto :internet
if "%CODE%"=="2" goto :luecken
echo  Das Laden der Karte ist an einem Programmfehler gescheitert ^(Code %CODE%^).
echo  Das liegt nicht an deinem Internet. Bitte die Meldung oben fotografieren und weitergeben.
echo  Ohne Offline-Karte laeuft das Spiel normal weiter.
goto :fehler

:internet
echo  Der Kartenserver ist nicht erreichbar. Bitte Internet pruefen und erneut versuchen.
goto :fehler

:luecken
echo  Ein Teil der Karte fehlt noch, vermutlich war die Verbindung kurz weg.
echo  Diese Datei einfach erneut starten, es wird nur der Rest geladen.
goto :fehler

:fehler
echo.
pause
exit /b %CODE%

:fertig
echo  Fertig. Beim naechsten Start von JANIQUIZITION wird die Karte automatisch genutzt.
pause
exit /b 0
