# Redesign: Bestandsaufnahme und Konzept (Phase 1)

Stand: 31.12.2026, Grundlage Commit `d15c142`. Prototyp: `prototype/`. Die App selbst ist unverändert, bis auf die Fehler aus Abschnitt 2, Punkt 5 (behoben).

## 1. Was heute da ist

| Bereich | Befund |
|---|---|
| Buzzer | **Gibt es nicht.** Kein Modus kennt „wer zuerst drückt“. Der Server bewertet nur die Eingangszeit einzelner Antworten. |
| Teams | **Gibt es nicht.** PANIK ist ein gemeinsames Spiel aller, keine Teamwertung. |
| Rückgängig | **Gibt es nicht.** Vorhanden: Punkte anpassen, Aufgabe neu starten, Antwort nachträglich prüfen (nur Einzigartig). |
| Spielwand | Serverlogik vorhanden (`phase: wall`, Auswahlreihenfolge, `h.setPicker`), aber nur für das alte Paketformat. Wiederverwendbar. |
| Zufallsreihenfolge | Fehlt, einfach zu ergänzen (Plan beim Raumstart mischen). |
| Avatare | Acht Merkmale je Spieler, keine Stimmungen, keine Sperre gegen Doppelte, kein eigenes Bild. |
| Higher or Lower | Fehlt. Verwandt: Sortier’s!, Zeitsprung. |

### Spielmodi und ihre Interaktion

| Spiel | Handy heute | Vorschlag |
|---|---|---|
| Wo zur Hölle? | Pin setzen | bleibt, größere Karte |
| Matchmaker | Paare verbinden | bleibt |
| Sortier’s! | Karten ordnen | bleibt |
| Einzigartig, Verdrehte Welt | Text | bleibt; Verdrehte Welt wahlweise mit Buzzer |
| Glitch | Stelle antippen | bleibt |
| Setz auf mich | Zahl, dann Einsatz | bleibt |
| Die Verbindung, Pixelpanik, Tonspur | Text, früher = mehr Punkte | **wahlweise mit Buzzer** |
| Schätzkorridor | Zahlenbereich | bleibt |
| Lügen haben kurze Beine | Text, dann Auswahl | bleibt |
| Duell, Arena | Multiple Choice | bleibt |
| Zeitsprung | Lücke wählen | bleibt, gleiche Bedienung wie Higher or Lower |
| Panik, Hochstapler | Code / Hinweis + Wahl | bleibt |
| Kickbase-Konsens, Final Lock | Wahl / gemischt | bleibt |

## 2. Die größten Bedienprobleme

1. **Moderator am Handy:** Über der eigentlichen Aufgabe liegen sechs Schalter in vier Zeilen; Ablauf, Spielerliste, Codes und PIN stehen immer offen darunter. Hauptaktion nicht im Daumenbereich.
2. **Vorbereitung denkt in Datenstrukturen:** Paket, Kategorie, Runde, Szene, Entwurf, Version, Veröffentlichen.
3. **Startseite beantwortet die wichtigste Frage nicht:** „Kann ich jetzt spielen?“ Der Start liegt an dritter Stelle.
4. **TV nutzt die Bühne nicht:** Spieler verschwinden während der Aufgaben, viel Leerfläche, jede Runde sieht gleich aus.
5. **Fehler:** In der TV-Lobby (1920×1080) ragt der Block mit dem QR-Code rechts aus dem Bild; auf dem iPhone ist das Logo im Showmaster-Login abgeschnitten.

## 3. Gestaltung

- **Idee: Pulte.** Statt Webcams stehen die Avatare hinter Studiopulten in ihrer Farbe, die ganze Show am selben Platz. Am Pult passiert alles: dran sein (Pult leuchtet), Antwort (Tafel darüber), Punkte (+225 am Pult), Freude und Ärger im Gesicht.
- **Farben:** ein Nachtviolett, zwei Flächen, **Gold** als einzige Akzentfarbe. Grün und Rot nur für richtig und falsch. Sonst Farbe nur durch die Spieler. Keine Verläufe auf Text, kein Leuchten.
- **Schrift:** Sofia Sans Extra Condensed für Titel und Zahlen, Sofia Sans für Text. Lokal eingebettet.
- **TV:** oben Spiel und Fortschritt, Mitte eine Aufgabe, unten die Pulte. Kleinste Schrift 28 px bei 1080p.
- **Handy:** eine Aufgabe je Bildschirm. Wartet man, sagt das Handy, auf wen.
- **Bewegung:** nur bei Ereignissen, unter einer Sekunde (Auslosung 4,3 s, überspringbar). „Bewegung reduzieren“ wird beachtet.

Übernommen aus den Vorlagen: dunkle Bühne, kompakte Titel, stabile Spielerleiste, Antworten über den Spielern, Zahlenleiste, Auslosung. Bewusst anders: Pulte und Avatare, Gold auf Violett, Zeichnungen statt Fotos, eigene Symbole.

## 4. Fairer Buzzer

1. Jedes Handy gleicht seine Uhr laufend mit dem Server ab (mehrere kurze Messungen, die schnellste zählt). Daraus ergibt sich je Handy eine **Unsicherheit** (halbe Laufzeit).
2. Beim Drücken schickt das Handy den Zeitpunkt mit. Der Server rechnet in Serverzeit um und begrenzt den Wert: nie vor der Freigabe, nie weiter zurück als die gemessene Laufzeit erlaubt.
3. Nach dem ersten Buzz wartet der Server ein kurzes Fenster (Vorschlag 150 ms), dann entscheidet er. Doppeltes Drücken und Wiederholungen zählen einmal.
4. Liegen zwei näher beisammen als ihre Unsicherheit, gilt das als **Gleichstand**. **Entschieden: Es entscheidet das Los**, ohne Blick auf den Punktestand. Der Showmaster kann immer übersteuern. TV zeigt „Gleichzeitig!“ statt erfundener Hundertstel.
5. Zeiten erscheinen nur bei knappen Entscheidungen und nur, wenn alle beteiligten Messungen genau genug sind. Fehlt der Abgleich, zählt der Eingang beim Server, ohne Zeitanzeige.
6. Jede Entscheidung steht mit Messwerten im Protokoll. Der Moderator kann jederzeit umentscheiden.

## 5. Higher or Lower

- **Einordnen:** reihum, eine Karte je Zug, 100 Punkte. Falsch: ein Versuch weg, Karte rückt an die richtige Stelle. Nach zwei Fehlern raus. Gleiche Werte: jede angrenzende Stelle gilt. Ende: Karten leer oder nur noch einer übrig.
- **Vergleich:** alle tippen gleichzeitig, 100 Punkte je Treffer. Gleicher Wert: beide Tipps richtig.
- Datenstand ist Pflicht bei veränderlichen Werten (Preise, Einwohner, Marktwerte).

## 6. Vorbereitung

Navigation: Spieleabend starten, erstellen, Meine Spieleabende, Fragenbibliothek, Einstellungen. Vier Schritte (Grundlagen, Spiele, Fragen, Übersicht), rechts immer der Abend mit Gesamtdauer. Intern bleibt alles wie heute: Starten veröffentlicht bei Änderungen still eine neue Version, laufende Räume behalten ihre. Das vorhandene automatische Speichern, die Wiederherstellung und die Kopien geteilter Runden werden weiterverwendet.

> **Stand:** Designrichtung freigegeben, Name bleibt JANIQUIZITION, Teams kamen als letzter Baustein.

## 7. Umsetzung nach Freigabe

1. Designsystem, Avatare, Pulte, TV-Rahmen; alle bestehenden Modi umziehen
2. Moderator-Handy, Rückgängig, Punktekorrektur mit Vorschau
3. Vorbereitung neu, Automatik
4. Buzzer (Server zuerst, mit Tests für Gleichzeitigkeit und Abbrüche)
5. Higher or Lower, Spielwand, Überraschungsshow
6. **Teams** (greift in Wertung und jeden Modus ein, größtes Risiko)
7. Praxistests mit 2/4/7 Spielern, neue Downloadversion

Datenbank: nur neue, optionale Felder. Alte Räume und Pakete bleiben lesbar.

## 8. Im Prototyp nur angedeutet

Teams auf TV und Handy, eigenes Foto, Einstellungen, Menüpunkte „Spieler verwalten“ und „Verbindung prüfen“, die übrigen Spielflächen. Das Referenzvideo konnte hier nicht abgespielt werden; Grundlage waren die acht Screenshots.
