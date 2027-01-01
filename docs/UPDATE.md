# Update (Release-Paket `JANIQUIZITION-Windows.zip`)

**Neue ZIP in einen eigenen, leeren Ordner entpacken und dort `JANIQUIZITION-AKTUALISIEREN.bat` starten.** Das Skript findet die bisherige Installation, prüft, dass sie nicht läuft, legt eine Sicherung und eine startbare Rückfallkopie daneben und tauscht dann nur die Programmdateien. Der Ordner `data` wird nicht angefasst.
Beim ersten Start von 1.0.0 entsteht zusätzlich `data\backups\vor-1.0.0-….db`. Diese Datei wird nie automatisch gelöscht.

- Rückweg: Programm schließen und im Ordner mit dem Zusatz `-RUECKFALL-…` `JANIQUIZITION-STARTEN.bat` starten.
- Bestehende Entwickler-Installation (mit `node_modules`): ZIP in denselben Ordner entpacken und künftig wie oben starten; `data` und das Admin-Passwort bleiben gültig.
- Zurück zur alten Version: `JANIQUIZITION-WIEDERHERSTELLEN.bat` mit einer Sicherung aus `data\backups`.

---

## Ältere Anleitung (Entwickler-Installation mit npm)


1. **JANIQUIZITION beenden** (Fenster schließen).
2. Ordner `data` an einen sicheren Ort **kopieren** (enthält `outplay.db` und die Karte `maps\outplay-karte.mbtiles` – Dateinamen bleiben bewusst unverändert, damit nichts verloren geht).
3. Neues ZIP **in einen neuen Ordner** entpacken. Den Ordner `data` aus dem alten Ordner hineinkopieren (nicht überschreiben lassen: die neue ZIP enthält keinen `data`-Ordner).
4. `JANIQUIZITION-STARTEN.bat` starten (die alten `OUTPLAY-*.bat` heißen jetzt `JANIQUIZITION-*.bat`).
5. Admin → **Start** → gelber Kasten **„Update verfügbar“** → **Jetzt sicher aktualisieren**. Es entsteht automatisch eine Sicherung in `data\backups`; neue Spiele und Pakete werden nur ergänzt, bestehende Versionen und Räume bleiben unverändert.
6. Im Showmaster-Pult das Paket wählen (Hauptshow vorausgewählt). Zum Ausprobieren: **„Neue Spielmodi – Testpaket“**.

Rückweg: `JANIQUIZITION-WIEDERHERSTELLEN.bat` mit einer Sicherung aus `data\backups`.
