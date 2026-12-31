// Prüft JEDE TV-Ansicht im echten Browser: nichts abgeschnitten, nichts überlagert, nichts zu klein, mittig, kein Scrollen, keine Fremdspieler/NaN.
// Aufruf: npm run build && node tests/e2e/tv-layout.mjs [filter]   (SHOTS=ordner → Bilder; ALL=1 → jedes Bild; PART=1/3 → nur ein Drittel)
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import { join } from 'node:path'; import { cpus } from 'node:os'; import { start } from './lib-tv.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS, filter = process.argv[2] ?? ''; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { port: PORT, frames, check, stop } = await start();
const all = frames().filter(f => f.id.includes(filter));
const SIZES = [ // Name, Breite, Höhe, Darstellungsgröße, Rand, jeder wievielte
  ['16x9', 1280, 720, 0, 0, 1], ['16x9-gross', 1280, 720, 1, 0, 1], ['16x9-extra', 1280, 720, 2, 0, 1], ['16x9-extra-rand', 1280, 720, 2, 5, 3], ['16x10', 1440, 900, 0, 0, 2], ['16x10-extra', 1440, 900, 2, 0, 3], ['4x3', 1024, 768, 0, 0, 3], ['4x3-extra', 1024, 768, 2, 3, 3], ['21x9', 1720, 720, 0, 0, 3]];
const jobs = [], [pi, pn] = (process.env.PART ?? '1/1').split('/').map(Number); const per = Math.max(20, Math.ceil(all.length / 6));
for (const s of SIZES) { const l = (filter ? all : all.filter((_, i) => i % s[5] === 0)).filter((_, i) => i % pn === pi - 1); for (let i = 0; i < l.length; i += per) jobs.push({ s, f: l.slice(i, i + per) }); }
const browser = await chromium.launch(); let n = 0; const fails = [], small = {};
async function worker() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [name, w, h, size, safe] = j.s, ctx = await browser.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(); let ws; let err = '';
    p.on('pageerror', e => { err += e.message + ' '; });
    await p.addInitScript(([a, b]) => localStorage.setItem('janiquizition.tv', JSON.stringify({ size: a, safe: b })), [size, safe]);
    let hi; const up = new Promise(r => { hi = r; });
    await p.routeWebSocket(/\/ws$/, x => { ws = x; x.onMessage(m => { if (JSON.parse(m).t === 'hello') { x.send(JSON.stringify({ t: 'hello_ok', now: Date.now() })); hi(); } }); });
    await p.goto(`http://127.0.0.1:${PORT}/tv/K7QM`); await up; let seq = 1; const send = v => ws.send(JSON.stringify({ t: 'state', view: { ...v, seq: ++seq, now: v.now } }));
    send(j.f[0].view); await p.getByRole('button', { name: 'Bildschirm starten' }).click(); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
    for (const f of j.f) {
      send(f.view); await p.waitForTimeout(f.id.startsWith('geo') ? 160 : 60); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const r = await p.evaluate(check); n++; const m = [...r.bad]; if (err) { m.push('Fehler: ' + err); err = ''; } if (r.pods && r.pods !== f.view.players.length) m.push(`Pulte ${r.pods} ≠ Spieler ${f.view.players.length}`);
      small[name] = Math.min(small[name] ?? 999, r.min);
      if (m.length) fails.push(`${name} ${f.id}: ${m.slice(0, 4).join(' | ')}`);
      if (SHOTS && (process.env.ALL || m.length)) await p.screenshot({ path: join(SHOTS, `${name}_${f.id.replace(/\//g, '_')}.png`) });
    }
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: Math.min(6, cpus().length) }, worker)); await browser.close(); stop();
console.log(`${n} Ansichten geprüft, ${fails.length} mit Mängeln. Kleinste Schrift (bezogen auf 1080 Zeilen):`, small); fails.sort().slice(0, Number(process.env.MAX ?? 70)).forEach(f => console.log('✗', f)); process.exit(fails.length ? 1 : 0);
