import { writeFileSync } from 'node:fs';
import { App } from './app';
import { STANDARD_MAIN, STANDARD_SECOND, STANDARD_SHOWS, LIBRARY } from '../content';

const port = Number(process.env.PORT ?? 8080);
const dataDir = process.env.DATA_DIR ?? './data';
const app = new App({
  book: { tiles: [] },   // frische Installation: keine Alt-Pakete, nur die zwei Standardpakete
  extraShows: STANDARD_SHOWS, library: LIBRARY,
  standard: { main: STANDARD_MAIN, second: STANDARD_SECOND },
  dbFile: `${dataDir}/outplay.db`,
  backupDir: `${dataDir}/backups`,
  staticDir: process.env.STATIC_DIR ?? 'dist',
  publicHost: process.env.OUTPLAY_HOST || process.env.PUBLIC_URL || undefined,
  hostPassword: process.env.HOST_PASSWORD || undefined,
  adminPassword: process.env.ADMIN_PASSWORD || undefined,
  mapFile: process.env.MAP_FILE || undefined,
});
// Gezielte Anpassung eines Abends, falls eine beiliegt. Ein Fehler darf den Start nie verhindern: Dann bleibt alles, wie es war.
// Mehrere Dateien laufen der Reihe nach, jede genau einmal (Merker in der Datenbank).
for (const file of process.env.PATCH_FILE ? [process.env.PATCH_FILE] : ['app/anpassung.json', 'app/anpassung-2.json']) try {
  const r = app.applyPatchFile(file);
  if (r?.state === 'angewendet') {
    const msg = [`Der Spieleabend wurde angepasst: ${r.texts} Texte korrigiert, ${r.questions} Fragen eingestellt${r.copies ? ` (${r.copies} davon als eigene Kopie, weil andere Abende sie mitbenutzen)` : ''}. Startbereit: ${r.ready ? 'ja' : 'nein'}`, ...r.notes.map(n => 'Bitte ansehen: ' + n)];
    msg.forEach(m => console.log('  ' + m)); writeFileSync(`${dataDir}/${file.endsWith('-2.json') ? 'anpassung-2' : 'anpassung'}.txt`, msg.join('\r\n') + '\r\n');
  } else if (r?.state === 'fehlt') console.log('  Der anzupassende Spieleabend ist in diesen Daten nicht vorhanden, es wurde nichts geändert.');
} catch (e) { console.error('  ✗ Die Anpassung des Spieleabends hat nicht geklappt, deine Inhalte sind unverändert:', (e as Error).message); }
app.listen(port).then(p => !process.env.OUTPLAY_QUIET && console.log(`JANIQUIZITION läuft auf Port ${p} (Daten: ${dataDir}, Räume geladen: ${app.rooms.size})`));
const stop = () => { app.close().finally(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
