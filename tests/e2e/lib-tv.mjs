// Gemeinsame Grundlage der TV-Prüfungen: liefert die gebaute App ohne Spielserver aus, erzeugt alle TV-Ansichten und misst sie im Browser.
import { createServer } from 'node:http'; import { readFileSync, existsSync, mkdtempSync } from 'node:fs'; import { join, extname } from 'node:path'; import { tmpdir } from 'node:os'; import { build } from 'esbuild';
const DIST = join(import.meta.dirname, '../../dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const srv = createServer((q, r) => { const p = q.url.split('?')[0]; if (p.startsWith('/api/media')) { r.writeHead(200, { 'content-type': 'image/png' }); return r.end(PNG); } if (p === '/api/netinfo') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ preferred: 'http://192.168.178.142:8080', candidates: [] })); } if (p.startsWith('/api')) { r.writeHead(404, { 'content-type': 'application/json' }); return r.end('{}'); } const f = join(DIST, p); const file = existsSync(f) && extname(f) ? f : join(DIST, 'index.html'); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); r.end(readFileSync(file)); });


/** Läuft im Browser: liefert die Liste der Mängel. */
export const check = () => {
  const bad = [], root = document.querySelector('.gtv'); if (!root) return { bad: ['keine Bühne'], min: 0 }; const R = root.getBoundingClientRect(), k = R.width / root.offsetWidth, eps = 2.5 * k + 1;
  if (R.left < -1 || R.top < -1 || R.right > innerWidth + 1 || R.bottom > innerHeight + 1) bad.push('Bühne größer als Fenster');
  if (Math.abs(R.left - (innerWidth - R.right)) > 2 || Math.abs(R.top - (innerHeight - R.bottom)) > 2) bad.push('nicht mittig');
  if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) bad.push('scrollt');
  const skip = '.motif,.drum,.confbox,.boltbox,.mapwrap,svg,.gate', texts = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const t = n.textContent.trim(), e = n.parentElement; if (!t || e.closest(skip)) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden') continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 1) texts.push({ e, r, t, s: parseFloat(cs.fontSize) }); if (/\bNaN\b|undefined|\[object|\bnull\b|nicht gebuzzert|keine Abgabe/i.test(t)) bad.push('Text „' + t + '“'); }
  let min = 999;
  for (const x of texts) {
    const h = x.r.height, slack = h * 0.24 + eps; { const px = x.s * (1080 / root.offsetHeight); if (px < (x.e.closest('.mk') ? 15.5 : 20)) bad.push('Schrift nur ' + Math.round(px) + ': ' + x.t.slice(0, 30)); min = Math.min(min, px); }
    if (x.r.left < R.left - eps || x.r.right > R.right + eps || x.r.top < R.top - slack || x.r.bottom > R.bottom + slack) bad.push('außerhalb: ' + x.t.slice(0, 40));
    for (let a = x.e; a && a !== root; a = a.parentElement) { const o = getComputedStyle(a); if (o.overflowX !== 'visible' || o.overflowY !== 'visible') { const q = a.getBoundingClientRect(); if (x.r.left < q.left - eps || x.r.right > q.right + eps || x.r.top < q.top - slack || x.r.bottom > q.bottom + slack) { bad.push('abgeschnitten: ' + x.t.slice(0, 40) + ' in .' + a.className); break; } } }
  }
  for (const f of root.querySelectorAll('.fit')) { const i = f.firstElementChild, b = f; if (b.clientHeight && (i.scrollHeight > b.clientHeight + 3 || i.scrollWidth > b.clientWidth + 3)) bad.push(`passt nicht: ${i.textContent.slice(0, 40)} (${i.scrollWidth}x${i.scrollHeight} in ${b.clientWidth}x${b.clientHeight})`); }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], b = texts[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue; const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), // sichtbare Buchstabenhöhe statt Zeilenkasten
      top = x => x.r.top + x.r.height * 0.2, bot = x => x.r.bottom - x.r.height * 0.22, oy = Math.min(bot(a), bot(b)) - Math.max(top(a), top(b)); if (ox > 4 * k && oy > 2 * k) bad.push(`überlagert: „${a.t.slice(0, 24)}“ × „${b.t.slice(0, 24)}“`); }
  const st = root.querySelector('.st'), pods = root.querySelector('.pods'); if (st && pods && st.getBoundingClientRect().bottom > pods.getBoundingClientRect().top + eps) bad.push('Spielfläche ragt in die Pulte');
  if (st) for (const e of st.querySelectorAll('img,.mapbox,.scenebox,.opt2,.kc,.hc,.cmp,.mr>div,.tile2,.qrbox,.wv')) { if (e.closest('.drum')) continue; const a = e.getBoundingClientRect(), b = st.getBoundingClientRect(); if (a.bottom > b.bottom + eps || a.top < b.top - eps || a.left < b.left - eps || a.right > b.right + eps) bad.push('Fläche ragt heraus: ' + (e.className || e.tagName)); }
  for (const f of st?.querySelectorAll('.am span') ?? []) { const l = st.querySelector('.ans2 b'), a = f.getBoundingClientRect(), b = l.getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 * k && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 8 * k) bad.push('Figur verdeckt die Lösung'); }
  for (const p of root.querySelectorAll('.pod')) { const q = p.getBoundingClientRect(); if (q.left < R.left - eps || q.right > R.right + eps) bad.push('Pult außerhalb'); }
  const qr = root.querySelector('.qrbox svg'); if (qr) { const a = qr.getBoundingClientRect(), b = root.querySelector('.qrbox').getBoundingClientRect(); if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom || Math.abs(a.width - a.height) > 2 || a.height < R.height * 0.2) bad.push('QR-Code beschnitten oder zu klein'); }
  return { bad: [...new Set(bad)], min: Math.round(min), pods: root.querySelectorAll('.pod').length };
};
export async function start() {
  const out = join(mkdtempSync(join(tmpdir(), 'tvf-')), 'f.mjs'); await build({ entryPoints: [join(import.meta.dirname, 'tv-frames.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' });
  const { frames } = await import(out); await new Promise(r => srv.listen(0, r)); return { port: srv.address().port, frames, check, stop: () => srv.close() };
}
