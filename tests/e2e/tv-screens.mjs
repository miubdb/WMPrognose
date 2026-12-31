// Bildschirmwechsel, Auflösungen, Windows-Skalierung und Browserzoom: EINE offene TV-Seite muss sich jedes Mal neu einpassen (ohne Neuladen).
// Browserzoom und Windows-Skalierung wirken im Browser gleich: weniger CSS-Pixel bei höherem Pixelverhältnis. Aufruf: node tests/e2e/tv-screens.mjs
import { createRequire } from 'node:module'; import { start } from './lib-tv.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { port, frames, check, stop } = await start(), browser = await chromium.launch(), all = frames(); let bad = 0, n = 0;
const RES = [[1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440], [3840, 2160], [1024, 768], [2560, 1080], [1080, 1080]], ZOOM = [0.67, 0.8, 1, 1.25, 1.5, 2];
const pick = ['rahmen/7/lobby', 'link/7/lang/4', 'geo/4/kurz/4', 'timeline/7/lang/4'].map(p => all.find(f => f.id.startsWith(p))); if (pick.some(x => !x)) throw new Error('Bild fehlt: ' + pick.map(x => x?.id));
await Promise.all([0, 1].map(async part => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p); let ws, hi; const up = new Promise(r => { hi = r; });
  await p.routeWebSocket(/\/ws$/, x => { ws = x; x.onMessage(m => { if (JSON.parse(m).t === 'hello') { x.send(JSON.stringify({ t: 'hello_ok', now: Date.now() })); hi(); } }); });
  await p.goto(`http://127.0.0.1:${port}/tv/K7QM`); await up; let seq = 1; const send = v => ws.send(JSON.stringify({ t: 'state', view: { ...v, seq: ++seq } }));
  send(pick[0].view); await p.getByRole('button', { name: 'Bildschirm starten' }).click();
  for (const [i, f] of pick.entries()) { if (i % 2 !== part) continue; send(f.view); await p.waitForTimeout(200);
    for (const [w, h] of RES) for (const z of ZOOM) { const vw = Math.round(w / z), vh = Math.round(h / z); await cdp.send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: z, mobile: false }); await p.waitForTimeout(45); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const r = await p.evaluate(check), u = await p.evaluate(() => { const q = document.querySelector('.gtv').getBoundingClientRect(); return { a: q.width * q.height / innerWidth / innerHeight, w: innerWidth }; }); n++; const m = [...r.bad]; if (u.w !== vw) m.push(`Fenster ${u.w} statt ${vw}`); if (u.a < (w / h >= 1.25 && w / h <= 2.4 ? 0.985 : 0.75)) m.push(`nutzt nur ${Math.round(u.a * 100)} %`);
      if (m.length) { bad++; if (bad < 25) console.log('✗', `${w}×${h} Zoom ${z * 100} % ${f.id}: ${m.slice(0, 3).join(' | ')}`); } } } await ctx.close(); }));
console.log(`${n} Kombinationen aus Auflösung und Zoom geprüft, ${bad} mit Mängeln.`); await browser.close(); stop(); process.exit(bad ? 1 : 0);
