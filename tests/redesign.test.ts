// Phase 3 des Redesigns: Buzzer, Rückgängig, Bewertung korrigieren, Automatik, Showformate, Teams, Higher or Lower, eigenes Bild.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine, type RoomOpts } from '../server/engine';
import { lot, rankPresses } from '../server/buzzer';
import { validSlots } from '../server/hilo';
import { buildPreview } from '../server/preview';
import { normalizeCategory, normalizeTask, validateTask } from '../shared/validate';
import type { BuzzerOpts, TaskDef, TileDef } from '../shared/types';
import { startEnv, post, Client, AV } from './helpers';

const BZ: BuzzerOpts = { on: true, wrong: 'open', minus: 0, answerSeconds: 10 };
const L = (over: any = {}): TaskDef => ({ mode: 'link', prompt: 'Was wird gesucht?', clues: ['a', 'b', 'c', 'd'], answer: 'Walkman', accept: [], clueSeconds: 20, points: 300, explain: 'x', ...over });
const TW: TaskDef = { mode: 'twist', prompt: 'p', twisted: 'Langsam', answer: 'Schnell', accept: [], seconds: 40, points: 300, explain: 'x' };
const HL = (variant: 'compare' | 'place', values = [10, 20, 20, 5, 50, 40, 30], over: any = {}): TaskDef => ({ mode: 'hilo', prompt: 'p', variant, unit: 'm', items: values.map((v, i) => ({ name: 'K' + i, value: v })), seconds: 20, points: 100, explain: 'x', ...over });
const tile = (id: string, tasks: TaskDef[], over: Partial<TileDef> = {}): TileDef => ({ id, title: id, topic: 't', icon: '❓', color: '#8b5cf6', mode: tasks[0].mode, kind: 'tile', football: false, blurb: 'b', tasks, ...over });
const FINAL = tile('fin', [{ mode: 'vote', prompt: 'Wer?', seconds: 30, points: 100, explain: 'x' }], { kind: 'final' });

function game(n: number, tiles: TileDef[], opts: RoomOpts = {}, start = true) {
  const eng = new Engine({ tiles: [...tiles, FINAL], show: [...tiles.map(t => ({ k: 'round' as const, cat: t.id })), { k: 'board' as const }, { k: 'final' as const, cat: 'fin' }], rules: { startCredit: 0 } });
  const g = { now: 1_800_000_000_000 }; const { room } = eng.newRoom('TEST', g.now, 'x', 'show', opts); const ids: string[] = [];
  for (let i = 0; i < n; i++) { const r = eng.join(room, 'P' + i, { ...AV, bg: 0 }, g.now); assert.ok(r.ok); ids.push(r.player.id); }
  const host = (a: any) => eng.act(room, { role: 'host' }, '', a, g.now) as { ok: boolean; err?: string }, pl = (i: number, a: any) => eng.act(room, { role: 'player', pid: ids[i] }, '', a, g.now) as { ok: boolean; err?: string };
  const adv = (ms: number, step = 100) => { for (let t = 0; t < ms; t += step) { g.now += step; eng.tick(room, g.now); } };
  const view = (w: 'host' | 'tv' | number) => eng.buildView(room, typeof w === 'number' ? { role: 'player', pid: ids[w] } : { role: w }, g.now);
  const buzz = (i: number, back = 5, u = 2) => pl(i, { k: 'submit', payload: { buzz: true, at: g.now - back, u, gen: view(i).round!.buzzer!.gen } });
  if (start) { host({ k: 'h.startShow' }); host({ k: 'h.introDone' }); }
  return { eng, room, ids, host, pl, adv, view, buzz, g, score: (i: number) => room.players[i].score };
}

test('Buzzer: früherer Druck gewinnt trotz späterer Zustellung, Uhr steht, richtige Antwort bringt den Wert des Hinweises', () => {
  const x = game(3, [tile('a', [L()], { buzzer: BZ })]); x.host({ k: 'h.begin' }); x.adv(1000);
  assert.equal(x.pl(0, { k: 'submit', payload: { answer: 'Walkman' } }).ok, false, 'Texteingabe ist bei Buzzer zu');
  assert.ok(x.buzz(0, 20).ok); x.g.now += 40; assert.ok(x.buzz(1, 90).ok);                          // P1 drückte 30 ms früher, kam aber später an
  assert.equal(x.view(0).round!.buzzer!.state, 'pressed'); x.adv(200);
  const b = x.view('tv').round!.buzzer!; assert.equal(b.active, x.ids[1]); assert.equal(b.worth, 300); assert.equal(b.close?.lot, false); assert.equal(b.close?.order[1].d, 30);
  assert.equal(x.view(1).round!.buzzer!.state, 'me'); assert.equal(x.view(2).round!.buzzer!.state, 'other');
  x.adv(60_000); assert.equal(x.view('tv').round!.data.level, 0, 'während der Antwort laufen keine Hinweise weiter');
  assert.ok(!JSON.stringify(x.view('tv')).includes('Walkman') && !JSON.stringify(x.view(0)).includes('Walkman'), 'Lösung bleibt geheim');
  assert.ok(x.host({ k: 'h.judge', ok: true }).ok); assert.equal(x.room.round!.stage, 'reveal'); assert.equal(x.score(1), 300);
  assert.deepEqual(x.view('tv').round!.results, { [x.ids[0]]: 0, [x.ids[1]]: 300, [x.ids[2]]: 0 });
});
test('Buzzer: falsche Antwort gibt für die anderen wieder frei, Minuspunkte, Wert sinkt mit den Hinweisen, alle raus = Auflösung', () => {
  const x = game(2, [tile('a', [L()], { buzzer: { ...BZ, minus: 50 } })]); x.host({ k: 'h.adjust', pid: 'p1', delta: 500, note: '' }); x.host({ k: 'h.begin' });
  x.adv(5000); x.buzz(0); x.adv(200); x.host({ k: 'h.judge', ok: false }); const b = x.view(0).round!.buzzer!; assert.equal(b.state, 'out'); assert.equal(x.view(1).round!.buzzer!.state, 'ready');
  assert.equal(x.buzz(0).ok, false); const left = x.room.round!.deadline! - x.g.now; assert.ok(left > 14_000 && left <= 15_100, 'Restzeit bleibt erhalten: ' + left);
  x.adv(20_000); assert.equal(x.view('tv').round!.data.level, 1); x.buzz(1); assert.equal(x.view('tv').round!.buzzer!.worth, 225);   // einziger Verbliebener: sofort entschieden
  x.host({ k: 'h.judge', ok: false }); assert.equal(x.room.round!.stage, 'reveal'); assert.equal(x.score(0), 450); assert.equal(x.score(1), -50, 'Minuspunkte bleiben stehen');
});
test('Buzzer: Reihenfolge „nächster Schnellster“ und „Frage beenden“', () => {
  const x = game(3, [tile('a', [L(), L()], { buzzer: { ...BZ, wrong: 'next' } })]); x.host({ k: 'h.begin' }); x.adv(500); x.buzz(2, 60); x.buzz(0, 20); x.adv(200);
  assert.equal(x.view('tv').round!.buzzer!.active, x.ids[2]); x.host({ k: 'h.judge', ok: false }); assert.equal(x.view('tv').round!.buzzer!.active, x.ids[0]);
  x.host({ k: 'h.judge', ok: true }); x.host({ k: 'h.next' }); assert.ok(x.host({ k: 'h.buzzer', opts: { ...BZ, wrong: 'end' } }).ok); x.host({ k: 'h.begin' }); x.adv(300); x.buzz(1); x.adv(200); x.host({ k: 'h.judge', ok: false }); assert.equal(x.room.round!.stage, 'reveal');
});
test('Buzzer: nicht messbarer Gleichstand wird ausgelost – unabhängig vom Punktestand', () => {
  const p = [{ pid: 'a', at: 1000, u: 6 }, { pid: 'b', at: 1005, u: 6 }, { pid: 'c', at: 1100, u: 6 }]; const old = lot.pick;
  lot.pick = () => 1; assert.deepEqual(rankPresses(p).order, ['b', 'a', 'c']); assert.equal(rankPresses(p).close?.lot, true); assert.deepEqual(rankPresses(p).close?.order.map(o => o.pid), ['b', 'a'], 'nur die Betroffenen'); lot.pick = old;
  const n = { a: 0, b: 0, c: 0 } as Record<string, number>; for (let i = 0; i < 2000; i++) n[rankPresses(p).order[0]]++; assert.equal(n.c, 0); assert.ok(n.a > 850 && n.b > 850, JSON.stringify(n));
  assert.equal(rankPresses([{ pid: 'a', at: 1000, u: 6 }, { pid: 'b', at: 1040, u: 6 }]).close?.lot, false);
});
test('Buzzer: Mehrfachdruck, verspätete Nachricht, erfundene Zeit, Pause und Eingriff des Showmasters', () => {
  const x = game(3, [tile('a', [L()], { buzzer: BZ })]); assert.equal(x.pl(0, { k: 'submit', payload: { buzz: true } }).ok, false, 'vor dem Start'); x.host({ k: 'h.begin' }); x.adv(3000);
  const gen = x.view(0).round!.buzzer!.gen; x.buzz(0); assert.ok(x.buzz(0).ok); assert.equal(x.room.round!.m.bz.press.length, 1);
  x.pl(1, { k: 'submit', payload: { buzz: true, at: x.g.now - 99_999, u: 1, gen } }); assert.ok(x.room.round!.m.bz.press[1].at >= x.g.now - 800, 'Rückdatierung begrenzt');
  x.adv(200); x.host({ k: 'h.buzz', op: 'open' }); assert.equal(x.pl(2, { k: 'submit', payload: { buzz: true, at: x.g.now, u: 2, gen } }).err, 'closed', 'Druck aus der vorigen Freigabe zählt nicht');
  x.host({ k: 'h.pause', paused: true }); assert.equal(x.buzz(2).err, 'paused'); x.host({ k: 'h.pause', paused: false }); assert.ok(x.host({ k: 'h.buzz', op: 'give', pid: x.ids[2] }).ok); assert.equal(x.view(2).round!.buzzer!.state, 'me');
  x.host({ k: 'h.buzz', op: 'lock' }); assert.equal(x.buzz(1).ok, false); x.host({ k: 'h.reveal' }); assert.equal(x.room.round!.stage, 'reveal');
});
test('Buzzer: Verdrehte Welt nutzt die Restzeit beim Druck; ohne Buzzer bleibt die Texteingabe', () => {
  const x = game(2, [tile('a', [TW, TW], { buzzer: BZ })]); x.host({ k: 'h.begin' }); x.adv(20_000); x.buzz(0); x.adv(9000); const w = x.view('tv').round!.buzzer!.worth; assert.ok(w > 215 && w < 235, String(w)); x.host({ k: 'h.judge', ok: true }); assert.equal(x.score(0), w);
  x.host({ k: 'h.next' }); x.host({ k: 'h.buzzer', opts: { ...BZ, on: false } }); x.host({ k: 'h.begin' }); assert.equal(x.view('tv').round!.buzzer, undefined); assert.ok(x.pl(0, { k: 'submit', payload: { answer: 'Schnell' } }).ok);
});

test('Rückgängig: Wertung, Punkte und Weiter werden zurückgenommen, die Uhr läuft dort weiter; Spieler bleiben angemeldet', () => {
  const x = game(2, [tile('a', [L(), L()], { buzzer: BZ })]); x.host({ k: 'h.begin' }); x.adv(4000); x.buzz(0); x.adv(200); x.host({ k: 'h.judge', ok: false }); assert.equal(x.view('host').host!.undo, 'Antwort gewertet'); x.adv(3000);
  assert.ok(x.host({ k: 'h.undo' }).ok); assert.equal(x.view('tv').round!.buzzer!.active, x.ids[0]); x.host({ k: 'h.judge', ok: true }); assert.equal(x.score(0), 300);
  x.host({ k: 'h.adjust', pid: x.ids[1], delta: 100, note: '' }); x.host({ k: 'h.undo' }); assert.equal(x.score(1), 0); assert.equal(x.score(0), 300);
  x.host({ k: 'h.next' }); x.host({ k: 'h.begin' }); x.adv(5000); const left = x.room.round!.deadline! - x.g.now; x.host({ k: 'h.reveal' }); x.adv(7000); const tok = x.room.players[0].tokenHash; x.host({ k: 'h.undo' }); assert.equal(x.room.round!.stage, 'open'); assert.equal(x.room.round!.deadline! - x.g.now, left); assert.equal(x.room.players[0].tokenHash, tok);
  for (let i = 0; i < 40; i++) x.host({ k: 'h.undo' }); assert.equal(x.host({ k: 'h.undo' }).err, 'nothing_to_undo');
});
test('Punktekorrektur ist gegen Doppelausführung geschützt; Bewertung einer Aufgabe kann nachträglich geändert werden', () => {
  const x = game(2, [tile('a', [L()])]); const a = { k: 'h.adjust' as const, pid: x.ids[0], delta: 50, note: '' }; x.eng.act(x.room, { role: 'host' }, 'r1', a, x.g.now); assert.ok(x.eng.act(x.room, { role: 'host' }, 'r1', a, x.g.now).ok); assert.equal(x.score(0), 50);
  x.host({ k: 'h.begin' }); x.pl(0, { k: 'submit', payload: { answer: 'Discman' } }); x.pl(1, { k: 'submit', payload: { answer: 'Walkman' } }); assert.equal(x.host({ k: 'h.mark', pid: x.ids[0], points: 300 }).ok, false); x.host({ k: 'h.reveal' });
  if (x.room.round!.stage !== 'reveal') { for (const g of x.view('host').round!.data.groups) if (g.state === 'unknown') x.host({ k: 'h.review', groupKey: g.key, decision: 'invalid' }); x.host({ k: 'h.reveal' }); }
  assert.equal(x.score(0), 50); assert.ok(x.host({ k: 'h.mark', pid: x.ids[0], points: 225 }).ok); assert.equal(x.score(0), 275); x.host({ k: 'h.mark', pid: x.ids[0], points: 0 }); assert.equal(x.score(0), 50);
  assert.equal(x.view('tv').round!.reveal.rows.find((r: any) => r.pid === x.ids[0]).correct, false);
});

test('Automatik: läuft von der Eröffnung bis zur Siegerehrung, wartet bei Pause, Anhalten und Buzzer', () => {
  const x = game(2, [tile('a', [L()], { buzzer: BZ }), tile('b', [TW])], { auto: true }, false); x.host({ k: 'h.startShow' }); assert.ok(x.view('host').room.auto!.at); x.adv(8000); assert.equal(x.room.phase, 'round');
  x.host({ k: 'h.hold' }); x.adv(60_000); assert.equal(x.room.round!.stage, 'intro', 'angehalten'); x.host({ k: 'h.begin' }); x.adv(1000); x.buzz(0); x.adv(120_000); assert.equal(x.room.round!.stage, 'open', 'gewertet wird nur vom Showmaster'); x.host({ k: 'h.judge', ok: true });
  x.host({ k: 'h.showPause', paused: true }); x.adv(60_000); assert.equal(x.room.round!.tileId, 'a'); x.host({ k: 'h.showPause', paused: false }); x.adv(16_000); assert.equal(x.room.round!.tileId, 'b');
  x.adv(400_000); assert.equal(x.room.phase, 'ceremony'); assert.equal(x.room.ceremonyStep, x.eng.ceremonySteps(x.room) - 1); assert.equal(x.host({ k: 'h.undo' }).ok, true); x.adv(60_000); assert.ok(x.room.ceremonyStep < x.eng.ceremonySteps(x.room) - 1, 'nach Rückgängig wartet die Automatik');
});

test('Spielwand: Spieler wählen abwechselnd, gespielte Felder sind zu, Sieger steht am Feld, Finale kommt separat', () => {
  const T3 = ['a', 'b', 'c'].map(i => tile(i, [TW])); const x = game(3, T3, { format: 'wall' }); assert.equal(x.room.phase, 'wall'); assert.equal(x.view('tv').wall!.tiles.length, 3); assert.equal(x.view('tv').wall!.tiles[0].mode, 'twist');
  const seen: string[] = []; for (const id of ['b', 'a', 'c']) { const p = x.ids.indexOf(x.room.pickerId!); seen.push(x.ids[p]); assert.equal(x.pl((p + 1) % 3, { k: 'pick', tileId: id }).ok, false); assert.ok(x.pl(p, { k: 'pick', tileId: id }).ok); x.host({ k: 'h.begin' }); x.pl(1, { k: 'submit', payload: { answer: 'Schnell' } }); x.host({ k: 'h.reveal' }); x.host({ k: 'h.next' }); if (id === 'b') { const t = x.view('tv').wall!.tiles.find(y => y.id === 'b')!; assert.equal(t.status, 'played'); assert.equal(t.winner, x.ids[1]); assert.equal(x.host({ k: 'h.pick', tileId: 'b' }).ok, false); } }
  assert.equal(new Set(seen).size, 3); assert.equal(x.room.phase, 'scoreboard'); x.host({ k: 'h.continue' }); assert.equal(x.room.round!.tileId, 'fin');
  const y = game(2, T3, { format: 'wall', pickRule: 'last' }); y.host({ k: 'h.pick', tileId: 'a' }); y.host({ k: 'h.begin' }); y.pl(0, { k: 'submit', payload: { answer: 'Schnell' } }); y.host({ k: 'h.reveal' }); y.host({ k: 'h.next' }); assert.equal(y.room.pickerId, y.ids[1], 'Letzter wählt');
});
test('Überraschungsshow: jede Runde genau einmal, Finale zuletzt, Programm wird nicht verraten', () => {
  const T6 = ['a', 'b', 'c', 'd', 'e', 'f'].map(i => tile(i, [TW])); const orders = new Set<string>(); for (let i = 0; i < 20; i++) { const x = game(2, T6, { format: 'random' }); const p = x.room.plan.filter(s => s.startsWith('tile:')); assert.equal(new Set(p).size, 7); assert.equal(p.at(-1), 'tile:fin'); orders.add(p.join()); }
  assert.ok(orders.size > 5); const x = game(2, T6, { format: 'random' }); assert.ok(x.view('tv').room.agenda!.some(a => a.title === 'Überraschung')); assert.ok(!x.view('host').room.agenda!.some(a => a.title === 'Überraschung'));
});
test('Proberunden überspringen: einzeln und für den ganzen Abend', () => {
  const P = { ...TW, practice: true } as TaskDef; const x = game(2, [tile('a', [P, TW])]); assert.equal(x.view('tv').round!.practice, true); x.host({ k: 'h.skipPractice' }); assert.equal(x.view('tv').round!.practice, false);
  const y = game(2, [tile('a', [P, TW])], { noPractice: true }); assert.equal(y.view('tv').round!.practice, false);
});
test('Teams: gleichmäßig verteilt, Summe bzw. Punkte pro Kopf, Zwischenstand und Teamsperre beim Buzzern', () => {
  const x = game(4, [tile('a', [L()], { buzzer: BZ })], { teams: 2 }); assert.deepEqual(x.room.players.map(p => p.teamId), ['t1', 't2', 't1', 't2']); x.host({ k: 'h.begin' }); x.buzz(0, 0); x.adv(200); x.host({ k: 'h.judge', ok: false }); assert.equal(x.view(2).round!.buzzer!.state, 'out', 'Mitspieler im selben Team'); x.buzz(1, 0); x.adv(200); x.host({ k: 'h.judge', ok: true });
  assert.deepEqual(x.view('tv').room.teams!.map(t => t.score), [0, 300]); x.host({ k: 'h.next' }); assert.equal(x.view('tv').scoreboard!.teams![0].id, 't2');
  const y = game(3, [tile('a', [L()])], { teams: 2 }); y.host({ k: 'h.adjust', pid: y.ids[0], delta: 100, note: '' }); y.host({ k: 'h.adjust', pid: y.ids[1], delta: 60, note: '' }); assert.deepEqual(y.view('tv').room.teams!.map(t => t.score), [50, 60]);
});

test('Higher or Lower: Vergleich – alle tippen, gleicher Wert zählt für beide, verdeckter Wert bleibt geheim', () => {
  const x = game(2, [tile('a', [HL('compare', [10, 20, 20, 5])])]); x.host({ k: 'h.begin' }); for (const w of ['tv', 0] as const) assert.equal(x.view(w).round!.data.right.value, null); assert.match(x.view('host').round!.data.solution, /20/);
  const step = (a: string, b: string) => { x.pl(0, { k: 'submit', payload: { guess: a } }); x.pl(1, { k: 'submit', payload: { guess: b } }); assert.equal(x.room.round!.stage, 'bet'); x.adv(5200); };
  step('hi', 'lo'); step('hi', 'lo'); step('hi', 'lo'); assert.equal(x.room.round!.stage, 'locked'); x.host({ k: 'h.reveal' }); assert.deepEqual([x.score(0), x.score(1)], [200, 200]);
});
test('Higher or Lower: Einordnen – reihum, zwei Fehler = raus, gleiche Werte an jeder angrenzenden Stelle, volle Durchgänge', () => {
  assert.deepEqual(validSlots([10, 20, 30], 20), [1, 2]); assert.deepEqual(validSlots([], 1), [0]); assert.deepEqual(validSlots([1, 1], 1), [0, 1, 2]);
  const x = game(2, [tile('a', [HL('place', [10, 20, 30, 5, 50, 40])])]); x.host({ k: 'h.begin' }); const turn = () => x.ids.indexOf(x.view('tv').round!.data.turn); assert.equal(turn(), 0); assert.equal(x.pl(1, { k: 'submit', payload: { slot: 0 } }).err, 'not_your_turn');
  x.pl(0, { k: 'submit', payload: { slot: 1 } }); assert.equal(x.view('tv').round!.data.res.ok, true); x.adv(5200); assert.equal(turn(), 1); x.pl(1, { k: 'submit', payload: { slot: 0 } }); assert.equal(x.view('tv').round!.data.lives[x.ids[1]], 1); x.adv(5200);
  x.pl(0, { k: 'submit', payload: { slot: 0 } }); x.adv(5200); x.adv(20_200); assert.equal(x.view('tv').round!.data.lives[x.ids[1]], 0, 'Zeit abgelaufen zählt als Fehler'); x.adv(5200);
  assert.equal(turn(), 0, 'nur noch Verbliebene'); x.pl(0, { k: 'submit', payload: { slot: 4 } }); x.adv(5200); assert.equal(x.room.round!.stage, 'locked'); x.host({ k: 'h.reveal' }); assert.deepEqual([x.score(0), x.score(1)], [300, 0]);
  const y = game(3, [tile('a', [HL('place')])]); y.host({ k: 'h.begin' }); let n = 0; while (y.room.round!.stage === 'open' && n < 20) { const d = y.view('host').round!.data; const v = [10, 20, 20, 5, 50, 40, 30][d.k]; const s = d.line.findIndex((c: any) => c.value >= v); y.pl(y.ids.indexOf(d.turn), { k: 'submit', payload: { slot: s < 0 ? d.line.length : s } }); y.adv(5200); n++; } assert.equal(n, 6); y.host({ k: 'h.reveal' }); assert.deepEqual([0, 1, 2].map(y.score), [200, 200, 200]);
});
test('Higher or Lower: Prüfung, Vorschau und Buzzer-Einstellung der Runde', () => {
  assert.deepEqual(validateTask(normalizeTask(HL('compare'))), []); assert.ok(validateTask(normalizeTask(HL('place', [1, 2]))).length); assert.ok(validateTask(normalizeTask(HL('compare', [1, NaN]))).some(e => /Zahlenwert/.test(e)));
  for (const v of ['compare', 'place'] as const) { const p = buildPreview(HL(v), {}); assert.ok(p.ok); assert.equal(p.frames.at(-1)!.tv.round!.stage, 'reveal'); assert.ok(p.scores[0].points > 0); }
  assert.equal(normalizeCategory({ title: 'x' }).buzzer, undefined); assert.deepEqual(normalizeCategory({ buzzer: { on: true, wrong: 'quatsch', minus: 9999 } }).buzzer, { on: true, wrong: 'open', minus: 500, answerSeconds: 10 });
});

test('Akzentfarbe je Raum einmalig; eigenes Bild wird über eine Adresse geliefert, nie im Live-Zustand', async () => {
  const x = game(8, [tile('a', [TW])]); assert.equal(new Set(x.room.players.map(p => p.avatar.bg)).size, 8);
  const env = await startEnv(); try {
    const room = (await post(env, '/api/rooms')).body; const j = (await post(env, `/api/rooms/${room.code}/join`, { name: 'A', avatar: AV })).body; const img = 'data:image/png;base64,' + Buffer.from('bild').toString('base64');
    assert.equal((await post(env, `/api/rooms/${room.code}/photo`, { token: 'falsch', photo: img })).status, 403); assert.equal((await post(env, `/api/rooms/${room.code}/photo`, { token: j.token, photo: 'data:text/html;base64,AAAA' })).status, 400); assert.equal((await post(env, `/api/rooms/${room.code}/photo`, { token: j.token, photo: img })).status, 200);
    const tv = new Client(env, 'tv', room.code); await tv.connect(); const a = tv.view!.players[0].avatar; assert.ok(a.photo?.startsWith('/api/photo/')); assert.ok(!JSON.stringify(tv.view).includes('base64')); const r = await fetch(env.url + a.photo); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(await r.text(), 'bild'); tv.ws.close();
  } finally { await env.close(); }
});
