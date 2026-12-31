// Prüfungen zu 1.0.0-rc1: Regeln, die nur für einzelne Abende gelten, und die einmalige Anpassung eines Abends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_REVEAL, Engine, QUICK_START } from '../server/engine';
import { normalizePack, ContentService } from '../server/content';
import { applyPatch } from '../server/patch';
import { Store } from '../server/store';
import { placeBonus } from '../shared/scoring';
import { normalizeTask, validateTask } from '../shared/validate';
import type { PackRules, TaskDef } from '../shared/types';

const T = (x: any): TaskDef => { const t = normalizeTask(x); assert.deepEqual(validateTask(t), []); return t; };
const av = { face: 0, skin: 0, hair: 0, hairColor: 0, hat: 0, shirt: 0, shirtColor: 0, acc: 0, bg: 0 };
const RULES: PackRules = { geoOwnTime: true, matchPoints: 250, matchBonus: [50, 30, 15], pixelPoints: [300, 250, 200, 150, 100], voteClear: true, betsFixed: true, estimateBets: [0, 50, 100, 150] };
function game(tasks: any[], rules: PackRules | undefined = RULES, buzzer?: any, n = 4) {
  const eng = new Engine({ tiles: [{ id: 'x', title: 'X', topic: '', icon: '', color: '#ffffff', mode: tasks[0].mode, kind: 'tile', football: false, blurb: '', tasks: tasks.map(T), ...(buzzer ? { buzzer } : {}) }], scenes: {}, rules } as any); let now = 1e12;
  const { room } = eng.newRoom('ABCD', now, 'x@1', 'classic'), ids: string[] = []; for (let i = 0; i < n; i++) { const r = eng.join(room, 'P' + i, { ...av, bg: i }, now); if (r.ok) ids.push(r.player.id); }
  const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now) as any, P = (i: number, payload: any) => eng.act(room, { role: 'player', pid: ids[i] }, '', { k: 'submit', payload }, now) as any;
  const wait = (ms: number) => { now += ms; eng.tick(room, now); }, view = (i?: number) => eng.buildView(room, i === undefined ? { role: 'host' } : { role: 'player', pid: ids[i] }, now).round!, sc = () => room.players.map(p => p.score);
  H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); H({ k: 'h.pick', tileId: 'x' }); H({ k: 'h.begin' });
  return { room, ids, H, P, wait, view, sc };
}
const est = { mode: 'estimate', prompt: 'Wie viele?', unit: 'Stück', answer: 100, seconds: 30, betSeconds: 15, points: 250, bets: [0, 50, 100, 150] };
const vote = { mode: 'vote', prompt: 'Wer?', seconds: 20, points: 150, candidate: 'Moderator' };
const match = { mode: 'match', prompt: 'Paare', pairs: [0, 1, 2, 3, 4, 5].map(i => ({ left: 'L' + i, right: 'R' + i })), order: [1, 0, 3, 2, 5, 4], seconds: 40 };

test('Tempo-Bonus nach Platz: exakt gleiche Zeit ist gleichauf, eine Millisekunde nicht', () => {
  const b = (o: Record<string, number>) => Object.entries(placeBonus(Object.entries(o).map(([pid, ms]) => ({ pid, ms })), [50, 30, 15])).sort().map(x => x[1].bonus);
  assert.deepEqual(b({ a: 1000, b: 1001, c: 3000, d: 4000 }), [50, 30, 15, 0]); assert.deepEqual(b({ a: 1000, b: 1000, c: 3000, d: 4000 }), [50, 50, 15, 0]);
});
test('Matchmaker: 250 anteilig, Bonus nur bei sechs richtigen, vollständig schlägt immer teilweise', () => {
  const g = game([match]); const { left, right } = g.view(0).data, good = left.map((l: string) => right.indexOf('R' + l.slice(1))), swap = [good[1], good[0], ...good.slice(2)];
  g.wait(1000); g.P(0, { pairs: swap, final: true }); g.wait(1000); g.P(1, { pairs: good, final: true }); g.P(2, { pairs: good, final: true }); g.wait(1000); g.P(3, { pairs: good, final: true }); g.wait(AUTO_REVEAL);
  assert.deepEqual(g.sc(), [167, 300, 300, 265]);
  const o = game([match], {}); const d = o.view(0).data, ok = d.left.map((l: string) => d.right.indexOf('R' + l.slice(1))); for (let i = 0; i < 4; i++) { o.wait(1000); o.P(i, { pairs: ok, final: true }); } o.wait(AUTO_REVEAL); assert.deepEqual(o.sc(), [375, 350, 325, 300], 'andere Abende unverändert');
});
test('Setz auf mich: feste Stufen ohne Guthaben, Verlust führt ins Minus; sonst gilt weiter die Hälfte', () => {
  const g = game([est]); [100, 90, 50, 10].forEach((value, i) => g.P(i, { value })); assert.equal(g.view().stage, 'bet'); assert.deepEqual(g.view(0).data.steps, [0, 50, 100, 150]);
  assert.equal(g.P(0, { amount: 75, target: g.ids[0] }).err, 'invalid_bet'); g.P(0, { amount: 150, target: g.ids[0] }); g.P(1, { amount: 50, target: g.ids[0] }); g.P(2, { amount: 0, target: null }); g.P(3, { amount: 150, target: g.ids[3] }); g.wait(AUTO_REVEAL);
  const s = g.sc(), r = g.view().reveal.guesses.map((x: any) => x.points); assert.equal(r[0], 250); assert.deepEqual(s, [400, r[1] + 50, r[2], r[3] - 150]); assert.ok(s[3] < 0);
  const o = game([est], {}); [100, 90, 50, 10].forEach((value, i) => o.P(i, { value })); assert.equal(o.P(0, { amount: 50, target: o.ids[0] }).err, 'not_enough_points');
});
test('Konsens: Selbstwahl und Moderator wählbar, Gleichstand an der Spitze bringt nichts', () => {
  const play = (t: (g: any) => string[], r?: PackRules) => { const g = game([vote], r); t(g).forEach((target, i) => assert.ok(g.P(i, { target }).ok)); g.wait(AUTO_REVEAL); return { s: g.sc(), r: g.view().reveal }; }, H = 'host:candidate';
  assert.deepEqual(play(g => [g.ids[0], g.ids[0], H, g.ids[1]]).s, [150, 150, 0, 0]); assert.deepEqual(play(g => [H, H, H, g.ids[3]]).s, [150, 150, 150, 0]);
  const t = play(g => [g.ids[0], g.ids[0], H, H]); assert.deepEqual(t.s, [0, 0, 0, 0]); assert.equal(t.r.tie, true); assert.deepEqual(play(g => [g.ids[0], g.ids[0], H, H], {}).s, [150, 150, 150, 150], 'andere Abende unverändert');
});
test('Pixelpanik mit Buzzer: eigene Stufenpunkte, −50, die übrigen dürfen weiter', () => {
  const px = 'data:image/png;base64,iVBORw0KGgo=', g = game([{ mode: 'pixel', prompt: 'Was?', answer: 'Hund', accept: ['Dackel'], levels: [px, px, px, px, px], levelSeconds: 6 }], RULES, { on: true, wrong: 'open', minus: 50, answerSeconds: 8 });
  assert.deepEqual(g.view().data.also, ['Dackel']); assert.equal(g.view(0).data.also, undefined); const buzz = (i: number) => { const r = g.P(i, { buzz: true, at: 0 }); g.wait(200); return r; };
  g.wait(6001); buzz(0); assert.equal(g.view().buzzer!.worth, 250); assert.equal(g.view().buzzer!.active, g.ids[0]); g.H({ k: 'h.judge', ok: false }); assert.equal(buzz(0).err, 'already_tried'); g.wait(6001); buzz(1); g.H({ k: 'h.judge', ok: true }); g.wait(AUTO_REVEAL);
  assert.deepEqual(g.sc(), [-50, 200, 0, 0]);
});
test('Karte: eigene Zeit unter 60 Sekunden nur mit Schalter', () => {
  const geo = { mode: 'geo', prompt: 'Wo?', map: 'world', answer: { lat: 1, lon: 1, label: 'Hier' }, seconds: 45, points: 250 };
  assert.equal(game([geo]).view().stageSeconds, 45); assert.equal(game([geo], {}).view().stageSeconds, 60); assert.ok(QUICK_START > 0);
});
test('Regeln überstehen das Speichern und tauchen bei anderen Abenden nicht auf', () => {
  const r = normalizePack({ name: 'A', rules: RULES }).rules; for (const [k, v] of Object.entries(RULES)) assert.deepEqual((r as any)[k], v, k);
  const o = normalizePack({ name: 'B', rules: { matchBonus: [1], pixelPoints: 'x' } }).rules as any; for (const k of ['geoOwnTime', 'matchPoints', 'matchBonus', 'pixelPoints', 'voteClear', 'betsFixed']) assert.equal(k in o, false, k);
});
test('Anpassung: einmalig, mit Sicherung, Kopie bei Mitnutzung, selbst Geändertes bleibt, ganz oder gar nicht', () => {
  const C = new ContentService(new Store(':memory:'), { tiles: [], scenes: {} } as any, () => 1e12), Q = (prompt: string) => C.createQuestion({ topic: 'T', task: { ...est, prompt } }).id, a = Q('Alt A'), b = Q('Alt B'), c = Q('Alt C');
  const R = (ids: string[], title: string) => C.createCategory({ title, topic: 'X', icon: '❓', blurb: 'x', kind: title === 'Ende' ? 'final' : 'tile', taskIds: ids, probes: [ids[0]] }).id, r1 = R([a, b, c], 'Eins'), r2 = R([a, c], 'Zwei'), end = R([Q('E1'), Q('E2')], 'Ende');
  const p1 = C.createPack({ name: 'Mein Abend', show: [{ k: 'round', cat: r1 }, { k: 'final', cat: end }] }).id, p2 = C.createPack({ name: 'Anderer', show: [{ k: 'round', cat: r2 }, { k: 'final', cat: end }] }).id; C.sync(p1); C.sync(p2); C.updateQuestion(b, { task: { ...est, prompt: 'Selbst geändert' } });
  const P = { id: 't', pack: p1, name: 'Mein Abend', rules: { betsFixed: true }, questions: { [a]: { fix: { prompt: ['Alt A', 'Neu A'] as [string, string] }, set: { seconds: 20 } }, [b]: { fix: { prompt: ['Alt B', 'Neu B'] as [string, string] }, set: { seconds: 20 } } } };
  assert.throws(() => applyPatch(C, P, () => false), /Sicherung/); assert.equal(C.getQuestion(a).task.prompt, 'Alt A');
  assert.throws(() => applyPatch(C, { ...P, questions: { ...P.questions, [c]: { set: { seconds: 1 } } } }, () => true)); assert.equal(C.getQuestion(a).task.prompt, 'Alt A', 'alles zurückgenommen');
  const r = applyPatch(C, P, () => true); assert.deepEqual([r.state, r.texts, r.copies, r.ready, r.notes.length], ['angewendet', 1, 1, true, 1]);
  const t = (id: string) => C.getQuestion(id).task as any; assert.deepEqual([t(a).prompt, t(a).seconds, t(b).prompt, t(b).seconds, t(c).seconds], ['Neu A', 30, 'Selbst geändert', 20, 30]);
  const one = C.getCategory(r1); assert.equal(t(one.taskIds[0]).seconds, 20); assert.equal(one.probes![0], one.taskIds[0]); assert.deepEqual(C.getCategory(r2).taskIds, [a, c]); assert.equal((C.getPack(p2).rules as any).betsFixed, undefined);
  C.updateQuestion(b, { task: { ...est, prompt: 'Später geändert' } }); assert.equal(applyPatch(C, P, () => true).state, 'schon erledigt'); assert.equal(t(b).prompt, 'Später geändert');
});
