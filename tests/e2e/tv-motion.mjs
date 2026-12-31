// Mit eingeschalteten Animationen: Auslosung, Buzzer-Blitz, Auflösung, Zwischenstand und Siegerehrung werden mehrmals WÄHREND der Bewegung gemessen.
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import { start } from './lib-tv.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'); const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { port, frames, check, stop } = await start(), browser = await chromium.launch(), all = frames(); let bad = 0, n = 0;
const at = p => { const f = all.find(x => x.id.startsWith(p)); if (!f) throw new Error('fehlt: ' + p); return f; };
const runs = [2, 4, 7].flatMap(c => [[`link-buzzer/${c}/lang/0`, `link-buzzer/${c}/lang/1`, `link-buzzer/${c}/lang/2`, `link-buzzer/${c}/lang/3`, `link-buzzer/${c}/lang/4`], [`geo/${c}/lang/3`, `geo/${c}/lang/4`, `rank/${c}/lang/3`, `vote/${c}/lang/4`], [`rahmen/${c}/zwischenstand`, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `rahmen/${c}/sieger${i}`).filter(p => all.some(f => f.id === p))]]);
const TIMES = [90, 260, 520, 900, 1500];
await Promise.all([0, 1, 2, 3].map(async wk => { for (const [ri, list] of runs.entries()) { if (ri % 4 !== wk) continue;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), p = await ctx.newPage(); let ws, hi; const up = new Promise(r => { hi = r; });
  await p.routeWebSocket(/\/ws$/, x => { ws = x; x.onMessage(m => { if (JSON.parse(m).t === 'hello') { x.send(JSON.stringify({ t: 'hello_ok', now: Date.now() })); hi(); } }); });
  await p.goto(`http://127.0.0.1:${port}/tv/K7QM`); await up; let seq = 1; const send = v => ws.send(JSON.stringify({ t: 'state', view: { ...v, seq: ++seq, room: { ...v.room, reduced: false } } }));
  send(at(list[0]).view); await p.getByRole('button', { name: 'Bildschirm starten' }).click();
  for (const id of list) { const f = at(id); send(f.view); let t0 = 0; for (const t of TIMES) { await p.waitForTimeout(t - t0); t0 = t; const r = await p.evaluate(check); if (id.includes('zwischenstand')) r.bad = r.bad.filter(x => !x.startsWith('überlagert')); /* Zeilen tauschen dort sichtbar die Plätze */ n++; if (SHOTS) await p.screenshot({ path: `${SHOTS}/${id.replace(/\//g, '_')}_${t}.png` }); if (r.bad.length) { bad++; if (bad < 25) console.log('✗', `${f.id} nach ${t} ms: ${r.bad.slice(0, 3).join(' | ')}`); } } }
  await ctx.close(); } }));
console.log(`${n} Momentaufnahmen während der Animationen, ${bad} mit Mängeln.`); await browser.close(); stop(); process.exit(bad ? 1 : 0);
