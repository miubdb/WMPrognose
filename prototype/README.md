# Design-Prototyp (Phase 2, zur Abnahme)

`prototype/index.html` im Browser öffnen, kein Server und kein Build nötig. Nur Beispieldaten, keine Verbindung zur echten App oder Datenbank.

- Weiße Leiste oben: Ansichten, Spielerzahl (2/4/7), Vollbild, Name (JANIQUIZITION/OUTPLAY). Sie gehört nicht zum Produkt.
- TV, Moderator- und Spieler-Handy teilen sich einen Zustand: am einen klicken, am anderen sehen. Leertaste = Buzzer.
- `assets.js` erzeugen: `node prototype/build-assets.mjs` (QR-Code, Europakarte aus Natural Earth, gemeinfrei).
- Schrift: Sofia Sans / Sofia Sans Extra Condensed (SIL OFL 1.1, `fonts/OFL.txt`). Alle Zeichnungen, Symbole, Avatare und Töne sind selbst erstellt.
