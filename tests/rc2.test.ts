// Prüfungen zu 1.0.0-rc2: Auflösung in Schritten, Einzigartig nur nach Bestätigung, freie Wetten, Finalbildschirm, Bild des Showmasters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_REVEAL, Engine } from '../server/engine';
import { normalizePack } from '../server/content';
import { scoreClosest } from '../shared/scoring';
import { normalizeTask, validateTask } from '../shared/validate';
import type { PackRules, TaskDef } from '../shared/types';

const T = (x: any): TaskDef => { const t = normalizeTask(x); assert.deepEqual(validateTask(t), []); return t; };
const av = { face: 0, skin: 0, hair: 0, hairColor: 0, hat: 0, shirt: 0, shirtColor: 0, acc: 0, bg: 0 }, px = 'data:image/png;base64,iVBORw0KGgo=';
const BZ = { on: true, wrong: 'open', minus: 50, answerSeconds: 8 };
function game(tasks: any[], rules: PackRules = {}, tile: any = {}, opts: any = {}) {
  const eng = new Engine({ tiles: [{ id: 'x', title: 'X', topic: '', icon: '', color: '#ffffff', mode: tasks[0].mode, kind: 'tile', football: false, blurb: '', tasks: tasks.map(T), ...tile }], scenes: {}, rules } as any); let now = 1e12;
  const { room } = eng.newRoom('ABCD', now, 'x@1', 'classic', opts), ids: string[] = []; for (let i = 0; i < 4; i++) { const r = eng.join(room, 'P' + i, { ...av, bg: i }, now); if (r.ok) ids.push(r.player.id); }
  const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now) as any, P = (i: number, payload: any) => eng.act(room, { role: 'player', pid: ids[i] }, '', { k: 'submit', payload }, now) as any;
  const wait = (ms: number) => { for (let t = 0; t < ms; t += 100) { now += 100; eng.tick(room, now); } }, view = (role: string | number = 'host') => eng.buildView(room, typeof role === 'number' ? { role: 'player', pid: ids[role] } : { role } as any, now), rv = (r?: string | number) => view(r).round!, sc = () => room.players.map(p => p.score);
  const pts = (i: number, delta: number) => assert.ok(H({ k: 'h.adjust', pid: ids[i], delta, note: '' }).ok);
  H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); if (tile.kind === 'final') { room.plan = ['final']; (eng as any).enterPlan(room, now); } else H({ k: 'h.pick', tileId: 'x' });
  return { eng, room, ids, H, P, wait, view, rv, sc, pts };
}
const buzz = (g: ReturnType<typeof game>, i: number, ok: boolean) => { assert.ok(g.P(i, { buzz: true, at: 0 }).ok); g.wait(300); assert.ok(g.H({ k: 'h.judge', ok }).ok); };
const link = { mode: 'link', prompt: 'Was?', clues: ['a', 'b', 'c', 'd'], answer: 'Hund', accept: [], clueSeconds: 10 };
const pixel = { mode: 'pixel', prompt: 'Was?', answer: 'Hund', accept: [], levels: [px, px, px, px, px], levelSeconds: 6 };
const geo = { mode: 'geo', prompt: 'Wo?', map: 'world', answer: { lat: 10, lon: 10, label: 'Hier' }, seconds: 60, points: 250 };
const uni = (o = {}) => ({ mode: 'unique', prompt: 'Land', seconds: 30, valid: [{ name: 'Brasilien', variants: ['Brasil'] }, { name: 'Peru', variants: [] }, { name: 'Chile', variants: [] }], closed: true, placeholder: 'Land', pointsUnique: 200, pointsShared: 0, ...o });
const est = { mode: 'estimate', prompt: 'Wie viele?', unit: 'Stück', answer: 100, seconds: 30, betSeconds: 15, points: 250, bets: [0, 50] };

test('Verbindung und Pixelpanik: früh richtig = Punkte stehen fest, Rest einzeln oder ganz aufdecken, nie neue Punkte', () => {
  for (const [task, of, secs] of [[link, 4, 10], [pixel, 5, 6]] as const) {
    const g = game([task, task], {}, { buzzer: BZ }); g.H({ k: 'h.begin' }); g.wait(secs * 1000 + 100); buzz(g, 1, true);
    assert.equal(g.rv('tv').stage, 'reveal'); assert.deepEqual(g.rv('tv').show, { n: 2, of }); const s = g.sc(), n = g.room.scoreLog.length; assert.ok(s[1] > 0);
    assert.equal(g.P(0, { buzz: true, at: 0 }).ok, false); g.wait(20_000); assert.equal(g.rv().show!.n, 2, 'nichts läuft von selbst weiter');
    assert.ok(g.H({ k: 'h.more', n: 2 }).ok); assert.equal(g.rv().show!.n, 3); assert.ok(g.H({ k: 'h.more', n: 2 }).dup, 'Doppelklick deckt nur einmal auf'); assert.equal(g.rv().show!.n, 3);
    g.H({ k: 'h.more', n: 3, all: true }); assert.equal(g.rv().show!.n, of); assert.ok(g.H({ k: 'h.more', n: of }).dup); g.H({ k: 'h.reveal' });
    assert.deepEqual(g.sc(), s); assert.equal(g.room.scoreLog.length, n); g.H({ k: 'h.next' }); assert.equal(g.rv().stage, 'intro'); assert.equal(g.rv().show, undefined); assert.equal(g.H({ k: 'h.more', n: 2 }).ok, false);
    const o = game([task], {}, { buzzer: BZ }); o.H({ k: 'h.begin' }); o.wait(of * secs * 1000 + AUTO_REVEAL + 500); assert.deepEqual(o.rv().show, { n: of, of }, 'niemand wusste es: alles offen'); assert.deepEqual(o.sc(), [0, 0, 0, 0]);
  }
});
test('Karte: automatisch nach der letzten Abgabe, dann weitester Tipp zuerst alle zwei Sekunden, Überspringen, Pause', () => {
  const play = () => { const g = game([geo, geo]); g.H({ k: 'h.begin' }); [40, 10, 25, 12].forEach((lat, i) => g.P(i, { lat, lon: 10 })); g.wait(AUTO_REVEAL + 100); assert.equal(g.rv().stage, 'reveal'); return g; };
  const g = play(), s = g.sc(), n = g.room.scoreLog.length; assert.deepEqual(g.rv('tv').reveal.guesses.map((x: any) => x.pid), [g.ids[1], g.ids[3], g.ids[2], g.ids[0]]); assert.equal(g.rv().show!.n, 0);
  g.wait(1600); assert.equal(g.rv().show!.n, 1); g.wait(1000); assert.equal(g.rv().show!.n, 1); g.wait(1000); assert.equal(g.rv().show!.n, 2);
  g.H({ k: 'h.showPause', paused: true }); g.wait(9000); assert.equal(g.rv().show!.n, 2); g.H({ k: 'h.showPause', paused: false }); g.wait(4500); assert.equal(g.rv().show!.n, 4); g.wait(9000); assert.equal(g.rv().show!.n, 4); assert.deepEqual(g.sc(), s); assert.equal(g.room.scoreLog.length, n);
  const o = play(); o.wait(1600); o.H({ k: 'h.more', n: 1, all: true }); assert.deepEqual(o.rv().show, { n: 4, of: 4 }); o.wait(5000); assert.deepEqual(o.sc(), s);
  const x = play(); x.H({ k: 'h.next' }); x.wait(9000); assert.equal(x.rv().stage, 'open'); assert.deepEqual(x.sc(), s);
});
test('Einzigartig: löst nie von selbst auf; Zuordnung bleibt automatisch, der Showmaster entscheidet', () => {
  const start = (o = {}) => { const g = game([uni(o)]); g.H({ k: 'h.begin' }); ['Brasil', 'Brasilien', 'Peru', 'Quatschland'].forEach((answer, i) => assert.ok(g.P(i, { answer }).ok)); return g; };
  const by = (g: any, i: number) => g.rv().data.groups.find((x: any) => x.members.includes(g.ids[i])), rev = (g: any, i: number, decision: any) => assert.ok(g.H({ k: 'h.review', groupKey: 'a:' + g.ids[i], decision }).ok);
  const g = start(); g.wait(20_000); assert.equal(g.rv().stage, 'review'); assert.deepEqual(g.sc(), [0, 0, 0, 0]); assert.equal(g.rv('tv').data.groups, undefined); assert.equal(g.rv(0).data.groups, undefined);
  assert.equal(by(g, 0).label, 'Brasilien'); assert.equal(by(g, 0).members.length, 2); assert.equal(by(g, 0).raw[g.ids[0]], 'Brasil'); assert.equal(by(g, 3).state, 'invalid');
  g.H({ k: 'h.reveal' }); assert.deepEqual(g.sc(), [0, 0, 200, 0]);
  const t = start(); rev(t, 0, 'split'); rev(t, 3, 'valid'); assert.deepEqual(by(t, 0).members, [t.ids[0]]); t.H({ k: 'h.reveal' }); assert.deepEqual(t.sc(), [200, 200, 200, 200], 'getrennt und in geschlossener Liste anerkannt');
  const m = start(); rev(m, 3, { sameAs: m.ids[2] }); assert.equal(by(m, 2).members.length, 2); rev(m, 1, 'invalid'); m.H({ k: 'h.reveal' }); assert.deepEqual(m.sc(), [200, 0, 0, 0], 'zusammengeführt und abgelehnt');
  const u = start(); rev(u, 3, { sameAs: u.ids[2] }); rev(u, 2, 'split'); assert.deepEqual(by(u, 2).members, [u.ids[2]]); rev(u, 2, 'auto'); assert.equal(by(u, 2).label, 'Peru');
  const w = game([uni()]); w.H({ k: 'h.begin' }); w.P(0, { answer: 'Peru' }); w.wait(45_000); assert.equal(w.rv().stage, 'review', 'Zeit um: Eingabe zu, aber keine Auflösung'); assert.equal(w.P(1, { answer: 'Chile' }).ok, false);
  const a = game([uni()], {}, {}, { auto: true }); a.H({ k: 'h.begin' }); a.P(0, { answer: 'Peru' }); a.wait(60_000); assert.equal(a.rv().stage, 'review', 'auch die Automatik wartet');
});
test('Setz auf mich, freie Wetten: beste Schätzung 250, Einsatz bis zum Punktestand, nie unter null durch eine Wette', () => {
  const R = { allIn: true }, start = (scores: number[], guesses: (number | null)[], rules: any = R) => { const g = game([est], rules); scores.forEach((s, i) => s && g.pts(i, s)); g.H({ k: 'h.begin' }); guesses.forEach((value, i) => value !== null && assert.ok(g.P(i, { value }).ok)); if (guesses.includes(null)) g.H({ k: 'h.lock' }); assert.equal(g.rv().stage, 'look'); g.wait(60_000); assert.equal(g.rv().stage, 'look', 'Ansehen läuft ohne Uhr'); assert.ok(g.H({ k: 'h.lock' }).ok); assert.equal(g.rv().stage, 'bet'); return g; };
  const g = start([400, 333, 0, -120], [100, 300, 90, 50]);
  assert.equal(g.rv(0).data.maxBet, 400); assert.equal(g.rv(3).data.maxBet, 0); assert.equal(g.P(0, { amount: 401, target: g.ids[0] }).err, 'not_enough_points'); assert.equal(g.P(2, { amount: 1, target: g.ids[0] }).err, 'not_enough_points'); assert.equal(g.P(3, { amount: 1, target: g.ids[0] }).err, 'not_enough_points'); assert.equal(g.P(0, { amount: 1.5, target: g.ids[0] }).ok, false); assert.equal(g.P(0, { amount: -5, target: g.ids[0] }).ok, false);
  assert.ok(g.P(0, { amount: 137, target: g.ids[0] }).ok); assert.ok(g.P(0, { amount: 137, target: g.ids[0] }).dup); assert.equal(g.P(0, { amount: 400, target: g.ids[0] }).err, 'already_submitted'); g.P(1, { amount: 333, target: g.ids[1] }); g.P(2, { amount: 0, target: null }); g.P(3, { amount: 0, target: null }); g.wait(AUTO_REVEAL + 100);
  assert.deepEqual(g.sc(), [400 + 250 + 137, 0, 0, -120]); const r = g.rv().reveal; assert.equal(r.allIn, true); assert.deepEqual(r.guesses.map((x: any) => x.points), [250, 0, 0, 0]); assert.deepEqual(r.bets.map((b: any) => b.delta), [137, -333]); assert.deepEqual(g.ids.map(i => r.before[i]), [400, 333, 0, -120]); assert.deepEqual(g.sc(), [787, 0, 0, -120]);
  const t = start([100, 100, 100, 100], [90, 110, 60, 200]); t.P(0, { amount: 100, target: t.ids[1] }); t.P(1, { amount: 50, target: t.ids[1] }); t.P(2, { amount: 100, target: t.ids[0] }); t.P(3, { amount: 100, target: t.ids[3] }); t.wait(AUTO_REVEAL + 100); assert.deepEqual(t.sc(), [450, 400, 200, 0], 'gleich gute beste Schätzungen: beide 250, Wetten auf beide gewinnen');
  const n = start([0, 0, 200, 0], [-150, 0, null, 330]); n.P(2, { amount: 200, target: n.ids[1] }); n.wait(36_000 + AUTO_REVEAL); assert.deepEqual(n.sc(), [0, 250, 400, 0], 'absolute Abweichung; ohne Schätzung keine Schätzpunkte, wetten geht');
  const c = start([300, 0, 0, 0], [100, 1, 1, 1]); c.P(0, { amount: 300, target: c.ids[1] }); c.pts(0, -200); c.H({ k: 'h.lock' }); c.H({ k: 'h.reveal' }); assert.deepEqual(c.sc(), [250, 0, 0, 0], 'Korrektur nach der Wette: es zählt nur, was noch da ist');
  assert.equal(scoreClosest({ a: 2.7, b: 2.78, c: 3 }, 2.74, 250).b.points, 250); assert.equal(scoreClosest({ a: 2.7, b: 2.78 }, 2.74, 250).a.points, 250);
  const p = game([{ ...est, practice: true }], R); p.pts(0, 100); p.H({ k: 'h.begin' }); [100, 1, 1, 1].forEach((value, i) => p.P(i, { value })); p.H({ k: 'h.lock' }); assert.equal(p.rv(1).data.maxBet, 1000, 'Übungspunkte, auch bei 0'); p.P(0, { amount: 100, target: p.ids[1] }); p.H({ k: 'h.lock' }); p.H({ k: 'h.reveal' }); assert.deepEqual(p.sc(), [100, 0, 0, 0], 'Probe bleibt ohne Wertung');
  const o = game([est]); o.pts(0, 100); o.H({ k: 'h.begin' }); [100, 90, 1, 1].forEach((value, i) => o.P(i, { value })); assert.equal(o.P(0, { amount: 51, target: o.ids[0] }).err, 'not_enough_points', 'andere Abende unverändert');
});
test('Finale: eigener Bildschirm, dann Erklärung, dann Frage – jeder Schritt braucht einen Klick; Bild des Showmasters nur als Adresse', () => {
  const vote = { mode: 'vote', prompt: 'Wer?', seconds: 20, points: 150 }, R = { finalCard: true, voteClear: true, hostName: 'Moderator', hostPhoto: 'data:image/jpeg;base64,AAAA' }, g = game([vote], R, { kind: 'final', title: 'Konsens' }, { auto: true });
  assert.equal(g.rv('tv').card, true); g.wait(60_000); assert.equal(g.rv().card, true); g.H({ k: 'h.auto', on: false }); g.H({ k: 'h.begin', card: true }); assert.equal(g.rv().card, undefined); assert.equal(g.rv().stage, 'intro'); assert.ok(g.H({ k: 'h.begin', card: true }).dup, 'Doppelklick startet keine Frage'); g.wait(60_000); assert.equal(g.rv().stage, 'intro');
  assert.deepEqual(g.rv('tv').facts, { points: 150, host: 'Moderator', clear: true }); g.H({ k: 'h.begin' }); const v = g.view(0); assert.match(v.round!.data.candidate.photo, /^\/api\/photo\/ABCD\/host\?v=/); assert.ok(!JSON.stringify(v).includes('base64')); assert.equal(v.players.length, 4);
  ['host:candidate', 'host:candidate', g.ids[2], g.ids[2]].forEach((target, i) => g.P(i, { target })); g.wait(AUTO_REVEAL + 100); assert.deepEqual(g.sc(), [0, 0, 0, 0]); assert.match(g.rv('tv').reveal.photo, /host/);
  assert.equal(game([vote], {}, { kind: 'final' }).rv().card, undefined); const n: any = normalizePack({ name: 'A', rules: { ...R, allIn: true } }).rules; assert.equal(n.hostPhoto, R.hostPhoto); assert.equal(n.finalCard, true); assert.equal(n.allIn, true); assert.equal((normalizePack({ name: 'A', rules: { hostPhoto: 'https://x/y.jpg' } }).rules as any).hostPhoto, undefined);
});
