// Aktualisiert eine bestehende Windows-Installation: Sicherung anlegen, Programmdateien austauschen, Ordner „data“ nicht anfassen.
// Aufruf aus dem NEUEN Ordner: node app/update.mjs [alter Ordner]   (Rückgabe: 0 fertig, 1 abgebrochen oder Fehler)
import { DatabaseSync } from 'node:sqlite';
import { createInterface } from 'node:readline';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const NEU = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const say = (s = '') => console.log(s ? '  ' + s : '');
const fail = m => { say(); say('✗ ' + m); say(); process.exit(1); };
const ver = d => { try { return readFileSync(join(d, 'VERSION'), 'utf8').trim(); } catch { return 'unbekannt'; } };
const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
const MARKE = 'RUECKFALLKOPIE.txt';
const isInstall = d => existsSync(join(d, 'data', 'outplay.db')) && existsSync(join(d, 'app', 'server.mjs'));
if (!['app/server.mjs', 'app/launcher.mjs', 'dist/index.html', 'runtime', 'VERSION'].every(f => existsSync(join(NEU, f)))) fail('Der neue Ordner ist unvollständig. Bitte das ZIP noch einmal vollständig entpacken.');
if (isInstall(NEU)) fail('Dieser Ordner enthält schon deine Daten und ist auf Version ' + ver(NEU) + '. Hier ist nichts zu tun, starte einfach JANIQUIZITION-STARTEN.bat.\n    Zum Aktualisieren das neue ZIP in einen eigenen, leeren Ordner entpacken und die Datei dort starten.');

/** Bisherige Installationen in der Nähe und an den üblichen Orten suchen. */
function search() {
  const found = new Map(), seen = new Set();
  const walk = (d, depth) => {
    const k = resolve(d).toLowerCase(); if (seen.has(k + depth)) return; seen.add(k + depth);
    if (isInstall(d) && !same(d, NEU) && !existsSync(join(d, MARKE))) found.set(k, resolve(d));
    if (depth <= 0) return; let list; try { list = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) if (e.isDirectory() && !/^(\.|\$|node_modules$|AppData$|Windows$|data$|dist$|runtime$|app$)/i.test(e.name)) walk(join(d, e.name), depth - 1);
  };
  walk(dirname(NEU), 2); walk(dirname(dirname(NEU)), 2);
  const h = homedir(); for (const n of ['Downloads', 'Desktop', 'Documents', 'Dokumente', 'OneDrive/Desktop', 'OneDrive/Dokumente', 'OneDrive/Documents']) walk(join(h, n), 3);
  return [...found.values()].map(d => ({ d, at: statSync(join(d, 'data', 'outplay.db')).mtimeMs })).sort((a, b) => b.at - a.at);
}
const evenings = d => { let db; try { db = new DatabaseSync(join(d, 'data', 'outplay.db')); return db.prepare("SELECT data FROM packs WHERE status<>'archived' ORDER BY updated DESC LIMIT 3").all().map(r => JSON.parse(r.data).name).filter(Boolean); } catch { return []; } finally { try { db?.close(); } catch { /* */ } } };
const rl = createInterface({ input: process.stdin, output: process.stdout }), lines = rl[Symbol.asyncIterator]();
const ask = async q => { process.stdout.write('  ' + q); const r = await lines.next(); return r.done ? '' : r.value.trim(); };

say(); say(`JANIQUIZITION aktualisieren auf Version ${ver(NEU)}`); say();
let alt = process.argv[2] ? resolve(process.argv[2].replace(/^"|"$/g, '')) : '';
if (!alt) {
  say('Suche deine bisherige Installation ...'); const list = search(); say();
  if (list.length) {
    list.forEach((x, i) => { const n = evenings(x.d); say(`[${i + 1}] ${x.d}`); say(`    Version ${ver(x.d)}, zuletzt benutzt am ${new Date(x.at).toLocaleString('de-DE')}${n.length ? ', mit: ' + n.join(', ') : ''}`); });
    say(); const a = await ask('Nummer eingeben, oder den alten Ordner in dieses Fenster ziehen, dann Enter: ');
    alt = /^\d+$/.test(a) ? list[Number(a) - 1]?.d ?? '' : a.replace(/^"|"$/g, '');
  } else { say('Keine Installation gefunden.'); alt = (await ask('Zieh den alten Ordner in dieses Fenster und drück Enter: ')).replace(/^"|"$/g, ''); }
}
if (!alt) fail('Abgebrochen, es wurde nichts verändert.');
alt = resolve(alt); if (basename(alt).toLowerCase() === 'data') alt = dirname(alt);
if (!isInstall(alt)) fail(`In „${alt}“ wurde keine JANIQUIZITION-Installation mit Daten gefunden. Es wurde nichts verändert.`);
if (same(alt, NEU)) fail('Alter und neuer Ordner sind derselbe. Es wurde nichts verändert.');

// Läuft das alte Programm noch? Exklusive Sperre gelingt nur, wenn niemand sonst die Datenbank offen hat.
const file = join(alt, 'data', 'outplay.db'); let db;
try { db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout = 1500; PRAGMA locking_mode = EXCLUSIVE; BEGIN IMMEDIATE; COMMIT;'); }
catch { try { db?.close(); } catch { /* */ } fail('JANIQUIZITION läuft noch. Bitte das schwarze Fenster schließen und dann noch einmal versuchen. Es wurde nichts verändert.'); }

// 1) Sicherung (vollständig, auch wenn das Programm zuletzt nicht sauber beendet wurde) und Kontrolle
const n = d => Object.fromEntries(['questions', 'categories', 'packs', 'pack_versions', 'rooms'].map(t => [t, d.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
const dir = join(alt, 'data', 'backups'), copy = join(dir, `vor-update-auf-${ver(NEU)}-${Date.now()}.db`); let count;
try {
  mkdirSync(dir, { recursive: true }); db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`); count = n(db);
  const c = new DatabaseSync(copy, { readOnly: true }); const ok = c.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' && JSON.stringify(n(c)) === JSON.stringify(count); c.close(); if (!ok) throw new Error('Sicherung unvollständig');
} catch (e) { try { db.close(); } catch { /* */ } fail('Die Sicherung konnte nicht angelegt werden, deshalb wurde nichts verändert. (' + e.message + ')'); }
db.close(); say(); say(`✓ Sicherung: ${copy}`); say(`  ${count.packs} Spieleabende, ${count.questions} Fragen, ${count.rooms} Räume`);

// 2) Bisherige Version samt Datenstand vollständig und startbar danebenlegen. Ohne diese Kopie wird nichts verändert.
let back = `${alt}-RUECKFALL-${ver(alt).replace(/[^\w.-]/g, '')}`; for (let i = 2; existsSync(back); i++) back = back.replace(/(_\d+)?$/, `_${i}`);
try {
  say('Lege eine Rückfallkopie der bisherigen Version an, das dauert einen Moment ...');
  const skip = new Set([join(alt, 'data', 'backups'), ...['', '-wal', '-shm', '-journal'].map(x => file + x)]);
  cpSync(alt, back, { recursive: true, filter: s => !skip.has(s) }); cpSync(copy, join(back, 'data', 'outplay.db'));
  const c = new DatabaseSync(join(back, 'data', 'outplay.db')), ok = JSON.stringify(n(c)) === JSON.stringify(count); c.close(); if (!ok || !isInstall(back) || ver(back) !== ver(alt)) throw new Error('Kopie unvollständig');
  writeFileSync(join(back, MARKE), `Rückfallkopie von JANIQUIZITION ${ver(alt)}, Stand vor dem Update auf ${ver(NEU)}.\r\nBei Problemen: das Programm im aktualisierten Ordner schließen und hier JANIQUIZITION-STARTEN.bat starten.\r\n`);
} catch (e) { try { rmSync(back, { recursive: true, force: true }); } catch { /* */ } fail(`Die Rückfallkopie konnte nicht angelegt werden, deshalb wurde nichts verändert. Ist genug Speicherplatz frei? (${e.message})`); }
say(`✓ Rückfallkopie: ${back}`);

// 3) Erst alles Neue danebenlegen, dann umschalten. Geht etwas schief, kommen die alten Dateien zurück.
const items = readdirSync(NEU).filter(f => f !== 'data' && !/\.(neu|alt)$/.test(f)), done = [];
try {
  for (const f of items) { const t = join(alt, f + '.neu'); rmSync(t, { recursive: true, force: true }); cpSync(join(NEU, f), t, { recursive: true }); }
  for (const f of items) { const p = join(alt, f), had = existsSync(p); rmSync(p + '.alt', { recursive: true, force: true }); if (had) renameSync(p, p + '.alt'); done.push([p, had]); renameSync(p + '.neu', p); }
} catch (e) {
  for (const [p, had] of done.reverse()) try { rmSync(p, { recursive: true, force: true }); if (had) renameSync(p + '.alt', p); } catch { /* */ }
  for (const f of items) rmSync(join(alt, f + '.neu'), { recursive: true, force: true });
  fail(`Die Programmdateien ließen sich nicht austauschen, die bisherige Version bleibt bestehen. Deine Daten sind unverändert. (${e.message})`);
}
for (const [p] of done) try { rmSync(p + '.alt', { recursive: true, force: true }); } catch { /* Rest stört nicht */ }
say(`✓ Programm aktualisiert auf Version ${ver(alt)}`); say('✓ Fragen, Spieleabende, Bilder, Gruppen und Passwort wurden nicht angefasst'); say();
say('Starte JANIQUIZITION ab jetzt wie gewohnt aus diesem Ordner:'); say(alt); say('Den neu entpackten Ordner kannst du löschen.'); say();
say('Falls etwas nicht klappt: Programm schließen und JANIQUIZITION-STARTEN.bat in der Rückfallkopie starten:'); say(back); say();
process.exit(0);
