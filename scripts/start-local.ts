// Komfort-Start für den Spieleabend (Windows/macOS/Linux): Prüfungen, Build, Netzwerkadresse wählen, Server starten.
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createServer } from 'node:net';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, accessSync, constants } from 'node:fs';
import { resolve, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { netInfo } from '../server/net';

const PORT = Number(process.env.PORT ?? 8080);
const dataDir = resolve(process.env.DATA_DIR ?? './data');
const line = (s = '') => console.log(s);
const die = (m: string): never => { console.error('\n✗ ' + m + '\n'); process.exit(1); };

/** Release-Paket (Windows-ZIP): fertig gebündelte Anwendung samt Node-Laufzeit – kein npm, kein Build. Entwicklung: Quellcode im Repository. */
const RELEASE = existsSync(join('app', 'server.mjs'));
const version = existsSync('VERSION') ? readFileSync('VERSION', 'utf8').trim() : 'dev';
const [maj, min] = process.versions.node.split('.').map(Number);
if (!RELEASE && maj < 24) die(`Node.js ${process.versions.node} ist zu alt. Benötigt wird Node 24 oder neuer (LTS) – https://nodejs.org`);

const newest = (dir: string): number => { let m = 0; if (!existsSync(dir)) return 0; for (const f of readdirSync(dir)) { const p = join(dir, f); const s = statSync(p); m = Math.max(m, s.isDirectory() ? newest(p) : s.mtimeMs); } return m; };
const dist = join('dist', 'index.html');
if (RELEASE) {
  if (!existsSync(dist)) die('Programmdateien unvollständig (dist\\index.html fehlt). Bitte das ZIP erneut vollständig entpacken – nicht direkt aus dem ZIP starten.');
} else if (!existsSync(dist) || statSync(dist).mtimeMs < Math.max(newest('web'), newest('shared'), newest('content'), statSync('package.json').mtimeMs)) {
  line('• Frontend wird gebaut (einmalig, dauert ca. 20 Sekunden) …');
  const r = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
  if (r.status !== 0) die('Der Frontend-Build ist fehlgeschlagen (siehe Meldungen oben).');
}

// Datenordner: beschreibbar? (z. B. nicht direkt aus dem ZIP oder aus einem schreibgeschützten Ordner starten)
try { mkdirSync(dataDir, { recursive: true }); accessSync(dataDir, constants.W_OK); } catch { die(`Der Datenordner „${dataDir}“ ist nicht beschreibbar. Bitte den Ordner JANIQUIZITION an einen normalen Ort verschieben (z. B. Dokumente oder Desktop) und dort starten.`); }
const firstStart = !existsSync(join(dataDir, 'outplay.db'));
// Update-Schutz: bei neuer Programmversion vorher eine Sicherheitskopie der Datenbank anlegen (nichts wird überschrieben)
try {
  const vf = join(dataDir, 'version.txt'); const last = existsSync(vf) ? readFileSync(vf, 'utf8').trim() : '';
  if (!firstStart && last !== version) { mkdirSync(join(dataDir, 'backups'), { recursive: true }); const db = new DatabaseSync(join(dataDir, 'outplay.db')); try { db.exec(`VACUUM INTO '${join(dataDir, 'backups', `vor-update-auf-${version}-${Date.now()}.db`).replace(/'/g, "''")}'`); } finally { db.close(); } line(`• Neue Version ${version}: Sicherheitskopie deiner Daten angelegt (data\\backups).`); }
  writeFileSync(vf, version + '\n');
} catch { /* Sicherung ist Zusatz – Start nicht blockieren */ }

const ADMIN = `http://localhost:${PORT}/admin`;
const openBrowser = () => { if (!RELEASE || process.env.JANIQ_NO_BROWSER) return; try { const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', ADMIN]] as const : process.platform === 'darwin' ? ['open', [ADMIN]] as const : ['xdg-open', [ADMIN]] as const; const p = spawn(c, [...a], { stdio: 'ignore', detached: true }); p.on('error', () => { /* Adresse steht im Fenster */ }); p.unref(); } catch { /* */ } };
const health = async (): Promise<any> => { try { const r = await fetch(`http://localhost:${PORT}/api/health`, { signal: AbortSignal.timeout(1500) }); return r.ok ? await r.json() : null; } catch { return null; } };

// Port frei? Läuft JANIQUIZITION schon, hilft der Browser mehr als eine Fehlermeldung.
if (!(await new Promise<boolean>(res => { const t = createServer(); t.once('error', () => res(false)); t.once('listening', () => t.close(() => res(true))); t.listen(PORT, '0.0.0.0'); }))) {
  const h = await health(); if (h?.mode !== 'local') die(`Port ${PORT} ist von einem anderen Programm belegt. Mit "set PORT=8081" lässt sich ein anderer Port wählen.`);
  if (h.version !== version) die(`Es läuft noch eine andere Version (${h.version ?? 'älter'}) in einem anderen Fenster. Bitte dieses Fenster schließen und dann Version ${version} erneut starten.`);
  line('JANIQUIZITION läuft bereits in einem anderen Fenster. Der Browser wird geöffnet.'); openBrowser(); await new Promise(r => setTimeout(r, 800)); process.exit(0);
}

// Netzwerkadresse
let host = process.env.OUTPLAY_HOST || process.env.PUBLIC_URL || '';
const info = netInfo(PORT, host || undefined);
if (!host) {
  const good = info.candidates.filter(c => !c.virtual);
  if (!good.length && !info.candidates.length) {
    line('⚠ Es wurde KEINE Netzwerkverbindung gefunden. Bitte den Laptop mit dem WLAN/LAN verbinden (oder einen Hotspot nutzen) und erneut starten.');
  } else if (good.length > 1) {
    line('Mehrere Netzwerkadapter gefunden – welcher ist das WLAN/LAN, mit dem die Handys verbunden sind?');
    good.forEach((c, i) => line(`  [${i + 1}] ${c.name}  →  http://${c.address}:${PORT}   (${c.kind})`));
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans: string = await new Promise(r => rl.question(`Nummer eingeben [1]: `, a => { rl.close(); r(a); }));
    const pick = good[Math.max(0, Math.min(good.length - 1, (parseInt(ans, 10) || 1) - 1))];
    host = `http://${pick.address}:${PORT}`;
  } else host = (good[0] ?? info.candidates[0]) ? `http://${(good[0] ?? info.candidates[0]).address}:${PORT}` : '';
}
const base = host ? (/^https?:\/\//.test(host) ? host : `http://${host}`) : '';

const url = base || `http://localhost:${PORT}`;
line();
line('══════════════════════════════════════════════════');
line(`  JANIQUIZITION ${version}   (kein Internet nötig)`);
line('══════════════════════════════════════════════════');
line('  1. Showmaster-Pult (Laptop/Tablet):');
line(`       ${url}/host`);
line('  2. Fernseher: dieselbe Adresse mit /tv/ + Raumcode');
line('     (der Raumcode steht im Showmaster-Pult)');
line('  3. Handys: QR-Code auf dem Fernseher scannen');
line();
line(`  Verwaltung (öffnet sich gleich):  http://localhost:${PORT}/admin `);
if (firstStart) { line('  ERSTER START: Im Browser öffnet sich gleich die Einrichtung –'); line('  dort legst du dein eigenes Admin-Passwort fest.'); line('  Windows fragt eventuell nach der Firewall: „Private Netzwerke“ erlauben,'); line('  damit Handys und Fernseher sich verbinden können.'); }
line('  Beenden: Fenster schließen');
line('══════════════════════════════════════════════════');
line();

const serverArgs = ['--disable-warning=ExperimentalWarning', ...(RELEASE ? [join('app', 'server.mjs')] : ['--import', 'tsx', 'server/index.ts'])];
const child = spawn(process.execPath, serverArgs, { stdio: 'inherit', env: { ...process.env, PORT: String(PORT), OUTPLAY_HOST: base || '', OUTPLAY_QUIET: '1', JANIQ_VERSION: version } });
child.on('exit', code => { if (code) console.error(`\n✗ JANIQUIZITION wurde unerwartet beendet (Code ${code}). Bitte das Fenster nicht schließen und den Text oben (Fehlermeldung) notieren oder fotografieren.\n`); process.exit(code ?? 0); });
// Browser erst öffnen, wenn der Server wirklich antwortet
void (async () => { for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 500)); if (await health()) return openBrowser(); } line('⚠ Der Server antwortet noch nicht. Öffne im Browser: ' + ADMIN); })();
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => child.kill(sig));
