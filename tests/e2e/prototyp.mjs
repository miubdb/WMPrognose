// Klickbarer Prototyp mit 2, 4 und 7 Spielern: keine Phantomspieler, kein NaN, kein „nicht gebuzzert“, Bühne mittig. Aufruf: node tests/e2e/prototyp.mjs
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'), br = await chromium.launch(), p = await br.newPage({ viewport: { width: 1600, height: 900 } }), fails = []; p.on('pageerror', e => fails.push(e.message));
await p.goto(new URL('../../prototype/index.html', import.meta.url).href); await p.waitForSelector('#bar button'); let n = 0;
for (const c of ['2', '4', '7']) for (const v of ['lobby', 'auswahl', 'buzzer', 'aufloesung', 'wand', 'higher-lower', 'zwischenstand', 'sieger', 'spieler', 'moderator']) {
  await p.click(`#bar [data-a=nav][data-v="${v}"]`); if (await p.locator('#cnt').count()) await p.selectOption('#cnt', c); await p.click(`#bar [data-a=nav][data-v="${v}"]`); await p.waitForTimeout(120); n++;
  const r = await p.evaluate(() => { const t = document.querySelector('#view').innerText, s = document.querySelector('#tvs')?.getBoundingClientRect(), b = document.querySelector('.tvbox')?.getBoundingClientRect(); return { bad: /NaN|undefined|nicht gebuzzert/i.exec(t)?.[0], cem: t.includes('Cem'), off: s ? Math.abs(s.top + s.height / 2 - (b.top + b.height / 2)) : 0 }; });
  if (r.bad) fails.push(`${v}/${c}: ${r.bad}`); if (c === '2' && r.cem) fails.push(`${v}/2: dritter Spieler sichtbar`); if (r.off > 2) fails.push(`${v}/${c}: Bühne ${Math.round(r.off)} px aus der Mitte`);
  if (process.env.SHOTS && v === 'aufloesung') await p.screenshot({ path: `${process.env.SHOTS}/proto-${c}.png` });
}
await br.close(); console.log(`${n} Prototyp-Ansichten. ${fails.length ? fails.join('\n') : 'Keine Fehler.'}`); process.exit(fails.length ? 1 : 0);
