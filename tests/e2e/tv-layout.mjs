// Prüft JEDE TV-Ansicht im echten Browser: nichts abgeschnitten, nichts überlagert, nichts zu klein, mittig, kein Scrollen, keine Fremdspieler/NaN.
// Aufruf: npm run build && node tests/e2e/tv-layout.mjs [filter]   (SHOTS=ordner → Bilder; ALL=1 → jedes Bild; PART=1/3 → nur ein Drittel)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { cpus } from 'node:os';
import { build } from 'esbuild'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os';
const out = join(mkdtempSync(join(tmpdir(), 'tvf-')), 'f.mjs'); await build({ entryPoints: [join(import.meta.dirname, 'tv-frames.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' });
const { frames } = await import(out);
const { chromium } = createRequire(import.meta.url)('playwright');
const DIST = join(import.meta.dirname, '../../dist'), SHOTS = process.env.SHOTS, filter = process.argv[2] ?? '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const srv = createServer((q, r) => { const p = q.url.split('?')[0]; if (p.startsWith('/api/media')) { r.writeHead(200, { 'content-type': 'image/png' }); return r.end(PNG); } if (p === '/api/netinfo') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ preferred: 'http://192.168.178.142:8080', candidates: [] })); } if (p.startsWith('/api')) { r.writeHead(404, { 'content-type': 'application/json' }); return r.end('{}'); } const f = join(DIST, p); const file = existsSync(f) && extname(f) ? f : join(DIST, 'index.html'); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); r.end(readFileSync(file)); });
await new Promise(r => srv.listen(0, r)); const PORT = srv.address().port;

/** Läuft im Browser: liefert die Liste der Mängel. */
const check = () => {
  const bad = [], root = document.querySelector('.gtv'); if (!root) return { bad: ['keine Bühne'], min: 0 }; const R = root.getBoundingClientRect(), k = R.width / root.offsetWidth, eps = 2.5 * k + 1;
  if (R.left < -1 || R.top < -1 || R.right > innerWidth + 1 || R.bottom > innerHeight + 1) bad.push('Bühne größer als Fenster');
  if (Math.abs(R.left - (innerWidth - R.right)) > 2 || Math.abs(R.top - (innerHeight - R.bottom)) > 2) bad.push('nicht mittig');
  if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) bad.push('scrollt');
  const skip = '.motif,.drum,.confbox,.boltbox,.mapwrap,svg,.gate', texts = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const t = n.textContent.trim(), e = n.parentElement; if (!t || e.closest(skip)) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden') continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 1) texts.push({ e, r, t, s: parseFloat(cs.fontSize) }); if (/\bNaN\b|undefined|\[object|\bnull\b|nicht gebuzzert|keine Abgabe/i.test(t)) bad.push('Text „' + t + '“'); }
  let min = 999;
  for (const x of texts) {
    const h = x.r.height, slack = h * 0.24 + eps; min = Math.min(min, x.s * (1080 / root.offsetHeight));
    if (x.r.left < R.left - eps || x.r.right > R.right + eps || x.r.top < R.top - slack || x.r.bottom > R.bottom + slack) bad.push('außerhalb: ' + x.t.slice(0, 40));
    for (let a = x.e; a && a !== root; a = a.parentElement) { const o = getComputedStyle(a); if (o.overflowX !== 'visible' || o.overflowY !== 'visible') { const q = a.getBoundingClientRect(); if (x.r.left < q.left - eps || x.r.right > q.right + eps || x.r.top < q.top - slack || x.r.bottom > q.bottom + slack) { bad.push('abgeschnitten: ' + x.t.slice(0, 40) + ' in .' + a.className); break; } } }
  }
  for (const f of root.querySelectorAll('.fit')) { const i = f.firstElementChild, b = f; if (b.clientHeight && (i.scrollHeight > b.clientHeight + 3 || i.scrollWidth > b.clientWidth + 3)) bad.push(`passt nicht: ${i.textContent.slice(0, 40)} (${i.scrollWidth}x${i.scrollHeight} in ${b.clientWidth}x${b.clientHeight})`); }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], b = texts[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue; const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), // sichtbare Buchstabenhöhe statt Zeilenkasten
      top = x => x.r.top + x.r.height * 0.2, bot = x => x.r.bottom - x.r.height * 0.22, oy = Math.min(bot(a), bot(b)) - Math.max(top(a), top(b)); if (ox > 4 * k && oy > 2 * k) bad.push(`überlagert: „${a.t.slice(0, 24)}“ × „${b.t.slice(0, 24)}“`); }
  const st = root.querySelector('.st'), pods = root.querySelector('.pods'); if (st && pods && st.getBoundingClientRect().bottom > pods.getBoundingClientRect().top + eps) bad.push('Spielfläche ragt in die Pulte');
  for (const p of root.querySelectorAll('.pod')) { const q = p.getBoundingClientRect(); if (q.left < R.left - eps || q.right > R.right + eps) bad.push('Pult außerhalb'); }
  const qr = root.querySelector('.qrbox svg'); if (qr) { const a = qr.getBoundingClientRect(), b = root.querySelector('.qrbox').getBoundingClientRect(); if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || Math.abs(a.width - a.height) > 2 || a.height < R.height * 0.2) bad.push('QR-Code beschnitten oder zu klein'); }
  return { bad: [...new Set(bad)], min: Math.round(min), pods: root.querySelectorAll('.pod').length };
};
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
      if (r.min < 22) m.push(`Schrift nur ${r.min}`); small[name] = Math.min(small[name] ?? 999, r.min);
      if (m.length) fails.push(`${name} ${f.id}: ${m.slice(0, 4).join(' | ')}`);
      if (SHOTS && (process.env.ALL || m.length)) await p.screenshot({ path: join(SHOTS, `${name}_${f.id.replace(/\//g, '_')}.png`) });
    }
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: Math.min(6, cpus().length) }, worker)); await browser.close(); srv.close();
console.log(`${n} Ansichten geprüft, ${fails.length} mit Mängeln. Kleinste Schrift (bezogen auf 1080 Zeilen):`, small); fails.sort().slice(0, Number(process.env.MAX ?? 70)).forEach(f => console.log('✗', f)); process.exit(fails.length ? 1 : 0);
