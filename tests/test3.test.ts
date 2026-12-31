// Prüfungen zu 1.0.0-test3: negative Punkte, AUS DER REIHE, Antwortart je Frage, Proben je Runde, Historie, Testmodus, Export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { Engine } from '../server/engine';
import { Store } from '../server/store';
import { ContentService } from '../server/content';
import { normalizeTask, validateTask } from '../shared/validate';
import { rankPlaces } from '../server/lineup';
import type { TaskDef } from '../shared/types';

const T = (x: any): TaskDef => { const t = normalizeTask(x); assert.deepEqual(validateTask(t), []); return t; };
const av = { face: 0, skin: 0, hair: 0, hairColor: 0, hat: 0, shirt: 0, shirtColor: 0, acc: 0, bg: 0 };
function game(tasks: any[], n = 3, opts: any = {}, tile: any = {}) {
  const eng = new Engine({ tiles: [{ id: 'x', title: 'X', topic: '', icon: '', color: '#ffffff', mode: tasks[0].mode, kind: 'tile', football: false, blurb: '', tasks: tasks.map(T), ...tile }], scenes: {} } as any); let now = 1e12;
  const { room } = eng.newRoom('ABCD', now, 'x@1', 'classic', opts), ids: string[] = []; for (let i = 0; i < n; i++) { const r = eng.join(room, 'P' + i, { ...av, bg: i }, now); if (r.ok) ids.push(r.player.id); }
  const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now), P = (id: string, payload: any) => eng.act(room, { role: 'player', pid: id }, '', { k: 'submit', payload }, now);
  const open = () => { H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); H({ k: 'h.pick', tileId: 'x' }); }, score = (id: string) => eng.buildView(room, { role: 'host' }, now).players.find(p => p.id === id)!.score, wait = (s: number) => { now += s * 1000; eng.tick(room, now); };
  return { eng, room, ids, H, P, open, score, wait, get now() { return now; }, d: () => eng.buildView(room, { role: 'host' }, now).round!.data };
}
const line = (o: any = {}) => ({ mode: 'lineup', prompt: 'Karriereende', variant: 'line', items: [['Völler', 1996], ['Matthäus', 2000], ['Zidane', 2006], ['Klose', 2016], ['Figo', 2009]].map(([name, value]) => ({ name, value })), start: 0, ...o });

test('Negative Punkte: 0 − 50 = −50 in neuen Räumen, ältere Räume enden weiter bei 0', () => {
  const g = game([{ mode: 'twist', prompt: 'p', twisted: 'Langsam', answer: 'Schnell', seconds: 30 }]); g.open(); const a = g.ids[0];
  assert.ok(g.H({ k: 'h.adjust', pid: a, delta: -50, note: '' }).ok); assert.equal(g.score(a), -50);
  const v = g.eng.buildView(g.room, { role: 'player', pid: a }, g.now); assert.equal(v.me!.score, -50); assert.equal(v.me!.rank, 3);
  g.H({ k: 'h.adjust', pid: a, delta: 20, note: '' }); assert.equal(g.score(a), -30); g.H({ k: 'h.undo' }); assert.equal(g.score(a), -50);
  const o = game([{ mode: 'twist', prompt: 'p', twisted: 'Langsam', answer: 'Schnell', seconds: 30 }]); delete o.room.neg; o.open(); o.H({ k: 'h.adjust', pid: o.ids[0], delta: -50, note: '' }); assert.equal(o.score(o.ids[0]), 0);
});
test('Setz auf mich: wer im Minus steht, kann nichts setzen und verliert nichts weiter', () => {
  const g = game([{ mode: 'estimate', prompt: 'p', unit: 'm', answer: 10, seconds: 30, betSeconds: 20, points: 300, bets: [0, 100] }]); g.open(); g.H({ k: 'h.adjust', pid: g.ids[0], delta: -80, note: '' }); g.H({ k: 'h.begin' });
  g.ids.forEach((i, n) => g.P(i, { value: 10 + n * 50 })); assert.equal(g.room.round!.stage, 'bet'); const v = g.eng.buildView(g.room, { role: 'player', pid: g.ids[2] }, g.now); assert.ok(v.round!.data.maxBet >= 0);
  g.H({ k: 'h.adjust', pid: g.ids[2], delta: -80, note: '' }); assert.equal(g.P(g.ids[2], { amount: 50, target: g.ids[0] }).ok, false); g.H({ k: 'h.reveal' }); assert.ok(g.room.scoreLog.filter(e => !e.manual).every(e => e.applied >= 0));
});
test('Buzzer mit Abzug führt ins Minus; Antwortart je Frage und Entscheidung des Moderators', () => {
  const q = (o = {}) => ({ mode: 'twist', prompt: 'p', twisted: 'Langsam', answer: 'Schnell', seconds: 30, ...o }), g = game([q({ answerBy: 'buzzer' }), q({ answerBy: 'input' })], 3, {}, { buzzer: { on: false, wrong: 'open', minus: 50, answerSeconds: 10, scale: true } });
  g.open(); g.H({ k: 'h.begin' }); const v = () => g.eng.buildView(g.room, { role: 'host' }, g.now).round!; assert.equal(v().buzzer?.on, true);
  assert.ok(g.H({ k: 'h.buzz', op: 'give', pid: g.ids[1] }).ok); assert.ok(g.H({ k: 'h.judge', ok: false }).ok); g.H({ k: 'h.reveal' }); assert.equal(g.score(g.ids[1]), -50);
  g.H({ k: 'h.next' }); assert.ok(!v().buzzer?.on); assert.ok(g.H({ k: 'h.buzzer', opts: { on: true, wrong: 'end', minus: 0, answerSeconds: 10 } }).ok); g.H({ k: 'h.begin' }); assert.equal(v().buzzer?.on, true);
});
test('AUS DER REIHE, wachsende Reihe: letzter Platz beginnt, richtig/falsch, Leben, Korrektur, Überspringen, Ende', () => {
  const g = game([line()]); g.open(); g.H({ k: 'h.adjust', pid: g.ids[2], delta: -50, note: '' }); g.H({ k: 'h.begin' }); let d = g.d(); const [a, b, c] = g.ids;
  assert.deepEqual(d.order, [c, a, b]); assert.equal(d.turn, c); assert.equal(d.pool.length, 4); assert.ok(d.pool.every((x: any) => x.value === null));
  assert.equal(g.P(a, { card: 1 }).ok, false); assert.ok(g.P(c, { card: 1, k: d.k }).ok); assert.equal(g.d().pick, 1); assert.ok(g.P(c, { card: 2, k: d.k }).ok);      // umentscheiden erlaubt
  assert.ok(g.P(c, { card: 2, slot: 1, k: d.k }).ok); d = g.d(); assert.equal(d.res.ok, true); assert.deepEqual(d.line.map((x: any) => x.i), [0, 2]);
  g.H({ k: 'h.lock' }); assert.equal(g.d().turn, a); g.P(a, { card: 1, slot: 2 }); d = g.d(); assert.equal(d.res.ok, false); assert.equal(d.lives[a], 1); assert.equal(d.pool.length, 3, 'falsch gelegte Karte ist wieder wählbar'); assert.deepEqual(d.line.map((x: any) => x.i), [0, 2]); assert.equal(d.slot, null); assert.equal(d.res.slot, undefined); assert.ok(d.pool.every((x: any) => x.value === null));
  assert.ok(g.H({ k: 'h.turn', op: 'ok' }).ok); assert.equal(g.d().lives[a], 2); assert.deepEqual(g.d().line.map((x: any) => x.i), [0, 1, 2]); assert.ok(g.H({ k: 'h.turn', op: 'no' }).ok); assert.equal(g.d().lives[a], 1); assert.deepEqual(g.d().line.map((x: any) => x.i), [0, 2]); assert.ok(g.d().pool.some((x: any) => x.i === 1));
  g.H({ k: 'h.lock' }); assert.equal(g.d().turn, b); assert.ok(g.H({ k: 'h.turn', op: 'skip' }).ok); assert.equal(g.d().lives[b], 2); assert.equal(g.d().turn, c);
  g.wait(21); assert.equal(g.d().res.late, true); assert.equal(g.d().lives[c], 1); g.wait(3); assert.equal(g.room.round!.stage, 'open');
  for (let i = 0; i < 20 && (g.room.round!.stage as string) !== 'locked'; i++) { const e = g.d(); if ((g.room.round!.stage as string) === 'open') { const card = e.pool[0].i, val = (line().items[card] as any).value; g.P(e.turn, { card, slot: e.line.filter((x: any) => x.value < val).length }); } g.H({ k: 'h.lock' }); }
  assert.equal(g.d().pool.length, 0); g.H({ k: 'h.reveal' }); const rows = g.room.round!.result!.reveal.rows; assert.equal(rows.reduce((s: number, r: any) => s + r.ok, 0), 4); assert.ok(rows.every((r: any) => r.points === r.ok * 100 + (r.alive && r.ok ? 100 : 0)));
});
test('AUS DER REIHE: gleiche Werte passen an jede angrenzende Stelle; zwei Fehler = raus; der Letzte spielt allein weiter, bis auch er raus ist', () => {
  const g = game([line({ items: [['A', 5], ['B', 5], ['C', 9], ['D', 1]].map(([name, value]) => ({ name, value })) })], 2); g.open(); g.H({ k: 'h.begin' }); const [a, b] = g.ids;
  g.P(a, { card: 1, slot: 0 }); assert.equal(g.d().res.ok, true); g.H({ k: 'h.lock' });
  g.P(b, { card: 2, slot: 0 }); assert.equal(g.d().lives[b], 1); g.H({ k: 'h.lock' }); g.H({ k: 'h.turn', op: 'skip' }); g.P(b, { card: 3, slot: 2 }); assert.equal(g.d().lives[b], 0); assert.equal(g.d().res.out, true); g.H({ k: 'h.lock' }); assert.equal(g.room.round!.stage, 'open'); assert.equal(g.d().turn, a);
  g.P(a, { card: 2, slot: 0 }); assert.equal(g.d().lives[a], 1); g.H({ k: 'h.lock' }); assert.equal(g.d().turn, a); g.P(a, { card: 2, slot: 0 }); assert.equal(g.d().lives[a], 0); g.wait(3); assert.equal(g.room.round!.stage as string, 'locked'); g.wait(2); assert.equal(g.room.round!.stage as string, 'reveal'); assert.equal(g.room.round!.result!.reveal.items.length, 4);
});
test('AUS DER REIHE, Rangliste: genauer Platz, geteilte Ränge, relative Variante', () => {
  const items = [['A', 1], ['B', 2], ['C', 2], ['D', 4], ['E', 5]].map(([name, value]) => ({ name, value })), t: any = T(line({ variant: 'rank', place: 'exact', items, start: 3 })); assert.deepEqual(rankPlaces(t, 1), [1, 2]);
  assert.ok(validateTask(normalizeTask(line({ variant: 'rank', items: items.map((x, i) => ({ ...x, value: i ? i + 2 : 1 })) }))).some(e => /lückenlos/.test(e)));
  const g = game([t], 2); g.open(); g.H({ k: 'h.begin' }); const [a, b] = g.ids; assert.equal(g.d().at[3].name, 'D'); assert.equal(g.P(a, { card: 1, slot: 3 }).ok, false);
  g.P(a, { card: 1, slot: 2 }); assert.equal(g.d().res.ok, true); assert.equal(g.d().at[2].name, 'B'); g.H({ k: 'h.lock' }); g.P(b, { card: 2, slot: 1 }); assert.equal(g.d().res.ok, true); assert.equal(g.d().at[1].name, 'C'); g.H({ k: 'h.lock' }); g.P(a, { card: 0, slot: 4 }); assert.equal(g.d().res.ok, false);
  const r = game([{ ...t, place: 'between' }], 2); r.open(); r.H({ k: 'h.begin' }); r.P(r.ids[0], { card: 0, slot: 0 }); assert.equal(r.d().res.ok, true); assert.equal(r.d().at[0].name, 'A');
});
test('Konsens: Name der Runde als Titel, Moderator für den ganzen Abend wählbar', () => {
  const g = game([{ mode: 'vote', prompt: 'Wer?', seconds: 30, points: 100 }], 3, {}, { kind: 'final', title: 'Grafrather-Konsens' }); assert.equal(g.eng.finalName(g.room), 'Grafrather-Konsens');
});
test('Testmodus: Bots spielen eine Runde, Moderator schließt ab, nichts landet in der Historie', () => {
  const g = game([line(), { mode: 'corridor', prompt: 'p', unit: 'm', answer: 100, seconds: 45, points: 300 }], 0, { bots: 4 }); let seen = 0; g.eng.onPlayed = () => { seen++; }; assert.equal(g.room.players.length, 4); g.open(); g.H({ k: 'h.begin' });
  for (let i = 0; i < 1500 && (g.room.round!.stage as string) !== 'locked'; i++) g.wait(0.5); assert.equal(g.room.round!.stage as string, 'locked'); assert.ok(Object.values<any>(g.room.round!.m.stat).some(s => s.ok > 0)); g.H({ k: 'h.reveal' }); g.H({ k: 'h.next' }); g.H({ k: 'h.begin' });
  for (let i = 0; i < 30 && g.room.round!.stage === 'open'; i++) g.wait(0.5); assert.ok(Object.keys(g.room.round!.pm).length > 0); assert.equal(seen, 0);
});
test('Historie, Gruppen, Proben je Runde, Export und Import', () => {
  const mk0 = () => new ContentService(new Store(join(mkdtempSync(join(tmpdir(), 't3-')), 'c.db')), { tiles: [], scenes: {} }), C = mk0(), img = 'data:image/png;base64,iVBORw0KGgo=', q = (p: string, o = {}) => C.createQuestion({ task: { mode: 'corridor', prompt: p, unit: 'm', answer: 5, seconds: 30, points: 300, ...o }, topic: 'T' }) as any;
  const a = q('Eins', { image: img }), b = q('Zwei'), lost = q('Nirgends eingeplant'), f = C.createQuestion({ task: { mode: 'vote', prompt: 'Wer?', seconds: 30, points: 100 }, topic: 'T' }) as any;
  const grp = C.saveGroup(null, { name: 'Grafrather Freunde', members: ['Anna', 'Ben', 'Anna'] }); assert.deepEqual(grp.members, ['Anna', 'Ben']); assert.throws(() => C.saveGroup(null, { name: 'grafrather freunde' }));
  const mk = (x: any) => C.createCategory({ title: 'R', topic: 't', icon: '❓', color: '#ffffff', football: false, blurb: 'b', ...x }) as any, c = mk({ kind: 'tile', taskIds: [b.id, a.id], probes: [b.id], buzzer: { on: false, wrong: 'next', minus: 50, answerSeconds: 10 } }), fin = mk({ title: 'Grafrather-Konsens', kind: 'final', taskIds: [f.id] });
  const p = C.createPack({ name: 'Abend', group: grp.id, rules: { hostName: 'Moderator' }, show: [{ k: 'round', cat: c.id }, { k: 'final', cat: fin.id }] }) as any, bb: any = C.buildBook(p.id), bk: any = bb; assert.deepEqual(bk.errors, []); assert.deepEqual(bk.book.tiles[0].tasks.map((t: any) => !!t.practice), [true, false]); assert.equal((C.listQuestions().find(x => x.id === b.id)!.task as any).practice, undefined);
  C.recordPlay({ room: 'R1', tile: bk.book.tiles[0], taskIndex: 1, pack: p.id + '@1', group: grp, players: ['Anna'], at: 5 }); C.recordPlay({ room: 'R1', tile: bk.book.tiles[0], taskIndex: 1, pack: p.id + '@1', group: grp, players: ['Anna'], at: 6 });
  const l = C.listQuestions(), one = l.find(x => x.id === a.id)!; assert.equal(one.plays.length, 1); assert.equal(one.plays[0].group, grp.id); assert.equal(one.usedIn.length, 1); assert.equal(l.find(x => x.id === b.id)!.plays.length, 0);
  const data = JSON.parse(JSON.stringify(C.export('all'))), D = mk0(); const res: any = D.import(data); assert.deepEqual(res.errors, []);
  const l2 = D.listQuestions(); assert.ok(l2.some(x => (x.task as any).prompt === 'Nirgends eingeplant')); const x = l2.find(y => (y.task as any).prompt === 'Eins')!; assert.equal((x.task as any).image, img); assert.equal(x.plays.length, 1); assert.equal(D.listGroups()[0].name, 'Grafrather Freunde');
  const cat: any = D.listCategories().find(y => y.title === 'R' && y.taskIds.includes(x.id)); assert.equal(cat.buzzer.minus, 50); assert.equal(cat.probes.length, 1); assert.equal((D as any).listPacks().find((y: any) => y.data.name === 'Abend')!.data.group, grp.id); void lost;
});
