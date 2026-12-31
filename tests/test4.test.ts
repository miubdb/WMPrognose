// Prüfungen zu 1.0.0-test4: Bindung der Eingaben an die Frage, Ablauf ohne Klicks, Bluff ohne Hinweis auf die Wahrheit, Tempo-Bonus, Mischung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_REVEAL, Engine, QUICK_START } from '../server/engine';
import { hitsTruth } from '../server/newmodes';
import { speedBonus } from '../shared/scoring';
import { normalizeTask, validateTask } from '../shared/validate';
import type { TaskDef } from '../shared/types';

const T = (x: any): TaskDef => { const t = normalizeTask(x); assert.deepEqual(validateTask(t), []); return t; };
const av = { face: 0, skin: 0, hair: 0, hairColor: 0, hat: 0, shirt: 0, shirtColor: 0, acc: 0, bg: 0 };
function game(tasks: any[], n = 3) {
  const eng = new Engine({ tiles: [{ id: 'x', title: 'X', topic: '', icon: '', color: '#ffffff', mode: tasks[0].mode, kind: 'tile', football: false, blurb: '', tasks: tasks.map(T) }], scenes: {} } as any); let now = 1e12;
  const { room } = eng.newRoom('ABCD', now, 'x@1', 'classic'), ids: string[] = []; for (let i = 0; i < n; i++) { const r = eng.join(room, 'P' + i, { ...av, bg: i }, now); if (r.ok) ids.push(r.player.id); }
  const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now), P = (i: number, payload: any, x: any = {}) => eng.act(room, { role: 'player', pid: ids[i] }, '', { k: 'submit', payload, ...x }, now);
  const wait = (ms: number) => { now += ms; eng.tick(room, now); }, view = (i?: number) => eng.buildView(room, i === undefined ? { role: 'host' } : { role: 'player', pid: ids[i] }, now).round!, sc = () => room.players.map(p => p.score);
  H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); H({ k: 'h.pick', tileId: 'x' });
  return { eng, room, ids, H, P, wait, view, sc };
}
const geo = (o = {}) => ({ mode: 'geo', prompt: 'Wo?', map: 'germany', answer: { lat: 50, lon: 10, label: 'Hier' }, seconds: 60, points: 300, ...o });
const bluff = (o = {}) => ({ mode: 'bluff', prompt: 'Was ist es?', answer: 'Schnecke', accept: [], seconds: 45, pickSeconds: 30, points: 200, bluffPoints: 100, ...o });
const match = (n: number) => ({ mode: 'match', prompt: 'Paare ' + n, pairs: [0, 1, 2, 3, 4, 5].map(i => ({ left: `L${n}${i}`, right: `R${n}${i}` })), order: [1, 0, 3, 2, 5, 4], seconds: 60 });
const sort = { mode: 'rank', variant: 'sort', prompt: 'Sortiere', items: ['a', 'b', 'c', 'd', 'e'].map(text => ({ text, value: '1' })), order: [1, 0, 2, 4, 3], topLabel: 'o', bottomLabel: 'u', secondsPerItem: 12, points: 300 };

test('Eingaben gelten nur für die Frage und Phase, die auf dem Handy zu sehen war', () => {
  const g = game([geo(), bluff()]); g.H({ k: 'h.begin' }); const old = g.view(0).rid; for (let i = 0; i < 3; i++) assert.ok(g.P(i, { lat: 50, lon: 10 }, { rid: old, st: 'open' }).ok);
  g.wait(AUTO_REVEAL); g.H({ k: 'h.next' }); g.wait(QUICK_START); assert.equal(g.view().mode, 'bluff'); assert.equal(g.view().stage, 'open');
  assert.equal((g.P(0, { lie: 'Verspätet' }, { rid: old, st: 'open' }) as any).err, 'stale'); assert.deepEqual(g.room.round!.pm, {});
  const rid = g.view(0).rid; for (let i = 0; i < 3; i++) assert.ok(g.P(i, { lie: 'Lüge ' + i }, { rid, st: 'open' }).ok); assert.equal(g.view().stage, 'bet');
  assert.equal((g.P(0, { lie: 'zu spät' }, { rid, st: 'open' }) as any).err, 'closed');
  g.H({ k: 'h.restartTask' }); g.wait(QUICK_START); assert.equal((g.P(0, { lie: 'alter Versuch' }, { rid, st: 'open' }) as any).err, 'stale');
});
test('„Zurück“ in eine andere Frage wird angekündigt und wartet dann auf den Showmaster', () => {
  const g = game([geo(), bluff()]); g.H({ k: 'h.begin' }); const far = () => g.eng.buildView(g.room, { role: 'host' }, 1e12).host!.undoFar; g.H({ k: 'h.reveal' }); assert.equal(far(), false);
  g.H({ k: 'h.next' }); g.wait(QUICK_START); assert.equal(g.view().stage, 'open'); assert.equal(far(), true);
  g.H({ k: 'h.undo' }); assert.equal(g.view().mode, 'geo'); assert.equal(g.view().stage, 'reveal'); g.H({ k: 'h.undo' }); assert.equal(g.view().stage, 'open');
  g.H({ k: 'h.lock' }); g.H({ k: 'h.undo' }); assert.equal(g.view().stage, 'open'); g.wait(100); assert.equal(g.view().stage, 'open');
});
test('Ablauf: Regeln nur einmal, alle fertig = Auflösung ohne Klick, danach wartet die Show; Pause hält alles an', () => {
  const g = game([geo({ practice: true }), geo(), geo()]); assert.equal(g.view().quick, undefined); g.wait(60_000); assert.equal(g.view().stage, 'intro', 'Regeln warten auf den Showmaster');
  g.H({ k: 'h.begin' }); for (let i = 0; i < 3; i++) g.P(i, { lat: 50, lon: 10 }); assert.equal(g.view().stage, 'locked'); g.wait(AUTO_REVEAL); assert.equal(g.view().stage, 'reveal');
  assert.deepEqual(g.view().results![g.ids[0]], 300); assert.deepEqual(g.sc(), [0, 0, 0], 'Probe zählt nicht'); g.wait(600_000); assert.equal(g.view().stage, 'reveal', 'ohne Automatik wartet die Show');
  g.H({ k: 'h.next' }); assert.equal(g.view().quick, true); assert.equal(g.view().practice, false); g.H({ k: 'h.showPause', paused: true }); g.wait(60_000); assert.equal(g.view().stage, 'intro'); g.H({ k: 'h.showPause', paused: false }); g.wait(QUICK_START); assert.equal(g.view().stage, 'open');
  g.wait(20_000); g.H({ k: 'h.rules', show: true }); assert.equal(g.view().rules, true); const left = g.view().pausedLeft; g.wait(90_000); assert.equal(g.view().pausedLeft, left); g.H({ k: 'h.rules', show: false }); assert.equal(g.view().stage, 'open');
  g.wait(40_001); assert.equal(g.view().stage, 'locked', 'Zeit um'); g.wait(AUTO_REVEAL); assert.equal(g.view().stage, 'reveal'); g.H({ k: 'h.undo' }); g.wait(60_000); assert.equal(g.view().stage, 'locked', 'nach „Zurück“ nicht sofort wieder auflösen');
});
test('Kartenfragen warten auf ladende Handys, aber nie endlos', () => {
  const g = game([geo()]); g.ids.forEach(i => g.eng.liveSet.add('ABCD:' + i)); const rdy = (i: number) => g.eng.act(g.room, { role: 'player', pid: g.ids[i] }, '', { k: 'ready', rid: g.view().rid }, 1e12);
  rdy(0); g.H({ k: 'h.begin' }); assert.equal(g.view().stage, 'intro'); assert.deepEqual(g.view().data.wait, [g.ids[1], g.ids[2]]); rdy(1); rdy(2); g.wait(100); assert.equal(g.view().stage, 'open');
  const h = game([geo()]); h.eng.liveSet.add('ABCD:' + h.ids[0]); h.H({ k: 'h.begin' }); h.wait(9000); assert.equal(h.view().stage, 'intro'); h.wait(1100); assert.equal(h.view().stage, 'open');
});
test('Bluff: Die Wahrheit als Lüge verrät nichts, wird nicht doppelt angeboten und sichert die Wissenspunkte; gleiche Lügen gehören allen Urhebern', () => {
  const g = game([bluff()], 5); g.H({ k: 'h.begin' }); const a = g.P(0, { lie: 'schneke' }), b = g.P(1, { lie: 'Käfer' }); assert.deepEqual(a, b, 'gleiche Antwort des Servers'); assert.equal((g.P(0, { lie: 'Igel' }) as any).err, 'already_submitted', 'kein Herantasten');
  assert.ok(!JSON.stringify(g.view(0)).includes('truth')); g.P(2, { lie: 'käfer ' }); g.P(3, { lie: 'Maus' }); g.P(4, { lie: 'Hund' });
  const o = g.view().data.options as any[]; assert.deepEqual(o.map(x => x.text).sort(), ['Hund', 'Käfer', 'Maus', 'Schnecke']); const id = (t: string) => o.find(x => x.text === t).id;
  assert.equal((g.P(2, { option: id('Käfer') }) as any).err, 'own_lie'); g.P(0, { option: id('Maus') }); g.P(1, { option: id('Schnecke') }); g.P(2, { option: id('Maus') }); g.P(3, { option: id('Käfer') }); g.P(4, { option: id('Käfer') }); g.wait(AUTO_REVEAL);
  assert.deepEqual(g.sc(), [200, 200 + 200, 200, 200, 0]); const r = g.view().reveal.rows; assert.deepEqual([r[1].know, r[1].bluff], [200, 200]);
  const n = { answer: '1980', accept: [] } as any; assert.equal(hitsTruth(n, '1981'), false); assert.equal(hitsTruth(n, ' 1980'), true);
});
test('Tempo-Bonus: 400/375/350/325/300, halbe Sekunde = gleichauf, Teillösungen ohne Bonus', () => {
  const b = (ms: number[], n = ms.length) => { const r = speedBonus(ms.map((x, i) => ({ pid: 'p' + i, ms: x })), n); return ms.map((_, i) => r['p' + i].bonus); };
  assert.deepEqual(b([1000, 2000, 3000, 4000, 5000]), [100, 75, 50, 25, 0]); assert.deepEqual(b([1000, 1400, 3000], 5), [100, 100, 50]); assert.deepEqual(b([1000, 9000], 8), [100, 86]); assert.deepEqual(b([500], 1), [0]);
  const g = game([match(1)], 5); g.H({ k: 'h.begin' }); const { L, R } = g.room.round!.m, ok = L.map((i: number) => R.indexOf(i)), five = ok.slice(); five[5] = -1;
  g.wait(1000); g.P(1, { pairs: five, final: true }); g.wait(1000); g.P(0, { pairs: ok, final: true }); g.H({ k: 'h.pause', paused: true }); g.wait(30_000); g.H({ k: 'h.pause', paused: false }); g.wait(1000); g.P(2, { pairs: ok, final: true }); g.H({ k: 'h.reveal' }); assert.deepEqual(g.sc(), [400, 250, 375, 0, 0]);
  assert.equal(g.view().reveal.rows[2].ms, 3000, 'Pause zählt nicht als Bedenkzeit');
});
test('Mischung: beide Matchmaker-Spalten und Sortier’s immer durcheinander, nie zweimal hintereinander gleich, für alle dieselbe', () => {
  const g = game([match(1), match(2), match(3), sort, sort]); let last = '';
  for (let i = 0; i < 3; i++) { g.H({ k: 'h.begin' }); const m = g.room.round!.m, key = m.R.map((x: number) => m.L.indexOf(x)); assert.ok(key.filter((v: number, k: number) => v === k).length <= 1); assert.notEqual(key.join(), last); last = key.join(); assert.deepEqual(g.view(0).data.left, g.view(1).data.left); assert.deepEqual(g.view(0).data.right, g.view(2).data.right); g.H({ k: 'h.reveal' }); g.H({ k: 'h.next' }); }
  g.H({ k: 'h.begin' }); const p = g.view(0).data.pool.map((x: any) => x.idx); assert.ok(p.filter((v: number, k: number) => v === k).length <= 1); assert.deepEqual(g.view(1).data.pool.map((x: any) => x.idx), p); g.H({ k: 'h.reveal' }); g.H({ k: 'h.next' }); g.H({ k: 'h.begin' }); assert.notDeepEqual(g.view(0).data.pool.map((x: any) => x.idx), p);
});
