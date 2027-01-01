// Prüfungen zu 1.0.0: Setz auf mich (Zeiten, Verzicht, Grenze, Nullstand), Abendprotokoll, Personen, Wiedererkennung, Sicherung und Löschschutz.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { App } from '../server/app';
import { AUTO_REVEAL, Engine } from '../server/engine';
import { normalizeTask } from '../shared/validate';

const av = (bg: number) => ({ face: 0, skin: 0, hair: 0, hairColor: 0, hat: 0, shirt: 0, shirtColor: 0, acc: 0, bg });
const est = { mode: 'estimate', prompt: 'Wie viele?', unit: 'Stück', answer: 100, seconds: 30, betSeconds: 15, points: 250, bets: [0, 50] }, vote = (prompt: string, x: any = {}) => ({ mode: 'vote', prompt, seconds: 20, points: 150, ...x });
function game(rules: any, scores: number[]) {
  const eng = new Engine({ tiles: [{ id: 'x', title: 'X', topic: '', icon: '', color: '#ffffff', mode: 'estimate', kind: 'tile', football: false, blurb: '', tasks: [normalizeTask(est)] }], scenes: {}, rules } as any); let now = 1e12; const { room } = eng.newRoom('ABCD', now, 'x@1', 'classic', {}), ids: string[] = [];
  for (let i = 0; i < 4; i++) { const r = eng.join(room, 'P' + i, av(i), now); if (r.ok) ids.push(r.player.id); } const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now) as any, P = (i: number, payload: any) => eng.act(room, { role: 'player', pid: ids[i] }, '', { k: 'submit', payload }, now) as any;
  const wait = (ms: number) => { for (let t = 0; t < ms; t += 100) { now += 100; eng.tick(room, now); } }, rv = (i?: number) => eng.buildView(room, i === undefined ? { role: 'host' } : { role: 'player', pid: ids[i] }, now).round!, sc = () => room.players.map(p => p.score);
  H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); scores.forEach((s, i) => s && H({ k: 'h.adjust', pid: ids[i], delta: s, note: '' })); H({ k: 'h.pick', tileId: 'x' }); H({ k: 'h.begin' }); return { ids, H, P, wait, rv, sc };
}
test('Setz auf mich: 40 s schätzen, in Ruhe ansehen, 35 s wetten; Zeitablauf heißt ohne Einsatz, Schätzpunkte gibt es trotzdem', () => {
  const g = game({ allIn: true, estimateSecs: 40, betSecs: 35 }, [500, 500, 0, -80]); [100, 90, 50, 10].forEach((value, i) => { if (i < 3) assert.ok(g.P(i, { value }).ok); }); g.wait(39_000); assert.equal(g.rv().stage, 'open'); g.wait(1_500); assert.equal(g.rv().stage, 'look');
  assert.equal(g.rv(2).data.guesses.length, 3); assert.ok(!g.rv().reveal, 'keine Lösung beim Ansehen'); assert.equal(g.P(0, { amount: 100, target: g.ids[0] }).ok, false, 'Ansehen ist noch keine Wettphase');
  g.wait(120_000); assert.equal(g.rv().stage, 'look'); g.H({ k: 'h.lock' }); g.wait(34_000); assert.equal(g.rv().stage, 'bet'); g.wait(1_500 + AUTO_REVEAL); assert.equal(g.rv().stage, 'reveal'); assert.deepEqual(g.sc(), [750, 500, 0, -80], 'niemand hat gesetzt, niemand verliert etwas'); assert.equal(g.rv().reveal.bets.length, 0);
});
test('Setz auf mich: Höchsteinsatz, ALL-IN, Nullstand und negativer Stand', () => {
  const c = game({ allIn: true, betCap: 50 }, [1000, 301, 0, -80]); [1, 100, 2, 3].forEach((value, i) => c.P(i, { value })); c.H({ k: 'h.lock' }); assert.deepEqual([0, 1, 2, 3].map(i => c.rv(i).data.maxBet), [500, 150, 0, 0]); assert.equal(c.P(0, { amount: 501, target: c.ids[1] }).err, 'not_enough_points'); assert.ok(c.P(0, { amount: 500, target: c.ids[1] }).ok); c.P(1, { amount: 0, target: null }); c.wait(36_000 + AUTO_REVEAL); assert.deepEqual(c.sc(), [1500, 551, 0, -80]);
  const a = game({ allIn: true }, [300, 200, 1, 0]); [1, 100, 2, 3].forEach((value, i) => a.P(i, { value })); a.H({ k: 'h.lock' }); assert.equal(a.P(3, { amount: 1, target: a.ids[1] }).err, 'not_enough_points'); a.P(0, { amount: 300, target: a.ids[0] }); a.P(1, { amount: 200, target: a.ids[1] }); a.P(2, { amount: 1, target: a.ids[1] }); a.wait(36_000 + AUTO_REVEAL); assert.deepEqual(a.sc(), [0, 650, 2, 0]);
  const r = a.rv().reveal; for (const b of r.bets) assert.equal(Math.abs(b.delta), b.amount); a.ids.forEach((id, i) => assert.equal(r.before[id] + (a.rv().results![id] ?? 0), a.sc()[i], 'alter Stand + Veränderung = neuer Stand'));
});

const dir = () => mkdtempSync(join(tmpdir(), 'v1-')), clock = { now: Date.parse('2030-01-05T19:00:00Z') };
const open = (d: string) => { const a = new App({ book: { tiles: [], scenes: {} }, dbFile: join(d, 'outplay.db'), backupDir: join(d, 'backups'), clock: () => clock.now, tickMs: 1e8 }) as any; live.push(a); return a; };
const live: any[] = []; after(() => live.forEach(a => { a.timers.forEach(clearInterval); a.closing = true; try { a.store.close(); } catch { /* schon zu */ } }));
const end = (a: any) => { a.timers.forEach(clearInterval); a.closing = true; a.store.close(); };
function setup(d: string) {
  const a = open(d), C = a.content, q = ['Wer lacht zuerst?', 'Wer kocht besser?', 'Wer schläft ein?'].map(p => C.createQuestion({ task: vote(p) }).id), f = C.createQuestion({ task: vote('Wer gewinnt?') }).id, pr = C.createQuestion({ task: vote('Wer übt?', { practice: true }) }).id;
  const round = C.createCategory({ title: 'Runde', topic: 'Test', blurb: 'Kurz erklärt.', mode: 'vote', taskIds: [pr, ...q] }).id, fin = C.createCategory({ title: 'Schluss', topic: 'Test', blurb: 'Kurz erklärt.', mode: 'vote', kind: 'final', taskIds: [f] }).id, grp = C.saveGroup(null, { name: 'Runde A', members: ['Ada', 'Bo', 'Cy', 'Di'] }).id;
  const pack = C.createPack({ name: 'Abend', group: grp, show: [{ k: 'round', cat: round }, { k: 'final', cat: fin }] }).id; assert.deepEqual(C.sync(pack).errors, []); return { a, q, f, grp, pack, ref: pack + '@' + C.getPack(pack).currentVersion };
}
/** Spielt einen Abend über die App-Schicht; Frage 3 wird übersprungen, nach Frage 1 gibt es eine Pause. */
function play(a: any, ref: string, code: string, names: string[], o: { test?: boolean; group?: any } = {}) {
  const e = a.engine, { room } = e.newRoom(code, clock.now, ref, 'show', {}); if (o.test) room.test = true; a.rooms.set(code, room); if (o.group) room.group = o.group; const ws = { readyState: 1, send() {}, terminate() {}, close() {} }, host: any = { role: 'host', room, ws }; a.conns.add(host);
  const cs = names.map((n, i) => { const r = e.join(room, n, av(i), clock.now), c = { role: 'player', pid: r.player.id, tokenHash: r.player.tokenHash, room, ws, alive: 1e15 }; a.conns.add(c); return c; }); a.syncLive?.(); a.commit(room); let n = 0; const act = (c: any, x: any) => a.handleAct(c, 'r' + n++, x), H = (x: any) => act(host, x), go = (ms: number) => { const t = clock.now + ms; while (clock.now < t) { clock.now += 250; a.tick(); } };
  go(60_000); H({ k: 'h.startShow' }); const start = clock.now; let guard = 0, paused = false; const at: number[] = [];
  while (room.phase !== 'ended' && guard++ < 400) {
    const r = room.round; if (room.phase === 'ceremony') { const s = room.ceremonyStep; go(3000); H({ k: 'h.ceremonyNext' }); if (room.ceremonyStep === s) break; continue; } if (room.phase !== 'round') { go(5000); H({ k: room.phase === 'intro' ? 'h.introDone' : 'h.continue' }); continue; }
    if (r.stage === 'intro') { if (r.tileId && r.taskIndex === 3 && at.length === 3) { at.push(0); H({ k: 'h.skipTask' }); continue; } go(2000); H({ k: 'h.begin' }); continue; }
    if (r.stage === 'open') { at.push(clock.now); cs.forEach((c, i) => { go(1000); act(c, { k: 'submit', payload: { target: cs[i < 3 ? 0 : 1].pid, pid: cs[0].pid }, rid: `${r.tileId}#${r.taskIndex}#${r.attempt}`, st: 'open' }); }); go(4000); if (room.round?.stage === 'open') H({ k: 'h.lock' }); continue; }
    if (r.stage === 'locked') { H({ k: 'h.reveal' }); continue; }
    if (r.stage === 'reveal') { go(5000); if (!paused && at.length === 2) { paused = true; H({ k: 'h.showPause', paused: true }); go(600_000); H({ k: 'h.showPause', paused: false }); } H({ k: 'h.next' }); continue; } go(500);
  }
  if (room.phase !== 'ended') H({ k: 'h.end' }); const id = `${code}@${room.createdAt}`; a.conns.clear(); return { id, room, start };
}
const levels = (C: any, ids: string[], qs: string[]) => qs.map(q => { const pl = C.listQuestions().find((x: any) => x.id === q).plays.filter((p: any) => !p.practice), n = ids.filter(i => pl.some((p: any) => p.people.includes(i))).length; return n === 0 ? 'neu' : n === ids.length ? 'alle' : 'einzelne'; });

test('Abendprotokoll: Dauer, Pause, Übersprungenes, Punkte; Testshows bleiben draußen; Abende überleben auch nach Wochen', () => {
  const d = dir(), s = setup(d), x = play(s.a, s.ref, 'ABCD', ['Ada', 'Bo', 'Cy', 'Di']), t = play(s.a, s.ref, 'TEST', ['A', 'B', 'C', 'D'], { test: true }), r = s.a.evenings.report(x.id);
  assert.equal(r.source, 'log'); assert.equal(r.state, 'done'); assert.ok(Math.abs(r.start - x.start) < 1000); assert.ok(Math.abs(r.pause - 600) <= 1); assert.ok(Math.abs(r.total - r.pause - r.play) <= 1); assert.equal(r.counts.played, 3); assert.equal(r.counts.skipped, 1); assert.equal(r.counts.practice, 1);
  assert.deepEqual(r.players.map((p: any) => p.score), [...x.room.players.map((p: any) => p.score)].sort((a, b) => b - a)); assert.equal(r.games.at(-1).final, true); for (const g of r.games) for (const k of g.tasks) if (k.status === 'played') { assert.equal(k.answers.length, 4); assert.ok(k.open <= 9 && k.secs < 60, 'Pause zählt nicht zur Frage'); }
  assert.deepEqual(s.a.evenings.list().map((l: any) => l.id), [x.id], 'Testshow erscheint nicht'); assert.equal(s.a.content.listQuestions().find((q: any) => q.id === s.q[0]).plays.length, 1); assert.ok(t.id); assert.ok(s.a.evenings.pace().vote.n >= 3);
  const csv = s.a.evenings.csv(x.id); assert.match(csv, /Ada/); assert.match(csv, /nicht gespielt/); end(s.a);
  clock.now += 40 * 86400_000; const b = open(d); clock.now += 3600_000; b.tick(); assert.deepEqual(b.evenings.list().map((l: any) => l.id), [x.id]); assert.deepEqual(b.evenings.report(x.id).players.map((p: any) => p.score), r.players.map((p: any) => p.score)); end(b);
  const c = open(d); assert.equal(c.evenings.list().length, 1, 'auch nach dem zweiten Start'); end(c);
});
test('Teilnehmer nachträglich: Zuordnung, Zusammenführen, Generalprobe, einzelne Fragen; Ampel richtet sich danach', () => {
  const d = dir(), s = setup(d), C = s.a.content, E = s.a.evenings, x = play(s.a, s.ref, 'EFGH', ['Ada', 'Bo', 'Cyrill', 'Gast']), by = (n: string) => C.listPeople().find((p: any) => p.name === n)?.id, four = ['Ada', 'Bo', 'Cy', 'Di'].map(by);
  E.update(x.id, { people: { Ada: by('Ada'), Bo: by('Bo'), Cyrill: by('Cy'), Gast: null }, confirm: true, group: s.grp, title: 'Erster Abend', note: 'schön' }); let r = E.report(x.id); assert.equal(r.title, 'Erster Abend'); assert.equal(r.groupName, 'Runde A'); assert.equal(r.players.find((p: any) => p.name === 'Gast').person, null);
  assert.deepEqual(levels(C, four, s.q), ['einzelne', 'einzelne', 'neu'], 'Übersprungenes ist nicht bekannt'); assert.deepEqual(levels(C, four.slice(0, 3), s.q), ['alle', 'alle', 'neu']); assert.deepEqual(levels(C, [four[3]], s.q), ['neu', 'neu', 'neu']);
  E.update(x.id, { extra: [four[3]] }); assert.deepEqual(levels(C, four, s.q), ['alle', 'alle', 'neu']);
  const keys = r.games.flatMap((g: any) => g.tasks).filter((t: any) => !t.practice), skip = keys.find((t: any) => t.status === 'skipped').key, first = keys[0].key; E.update(x.id, { marks: { [skip]: true, [first]: false } }); assert.deepEqual(levels(C, four, s.q), ['neu', 'alle', 'alle']); E.update(x.id, { marks: { [skip]: false, [first]: true } }); assert.deepEqual(levels(C, four, s.q), ['alle', 'alle', 'neu']);
  const dup = C.savePerson(null, { name: 'Adda' }).id; E.update(x.id, { people: { Ada: dup } }); C.mergePeople(by('Ada'), dup); assert.equal(by('Adda'), undefined); assert.equal(E.report(x.id).players.find((p: any) => p.name === 'Ada').person, by('Ada')); assert.ok(C.listPeople().find((p: any) => p.name === 'Ada').aliases.includes('Adda')); assert.equal(C.ensurePerson('adda'), by('Ada'), 'anderer Name wird erkannt');
  assert.throws(() => C.deletePerson(by('Ada'))); E.update(x.id, { kind: 'rehearsal' }); assert.deepEqual(levels(C, four, s.q), ['neu', 'neu', 'neu'], 'Generalprobe zählt nicht'); E.update(x.id, { kind: 'real' }); assert.deepEqual(levels(C, four, s.q), ['alle', 'alle', 'neu']); end(s.a);
});
test('Wiedererkennung: Kopien mit anderen Punkten oder Zeiten sind bekannt, eine andere Frage nicht', () => {
  const s = setup(dir()), C = s.a.content; play(s.a, s.ref, 'IJKL', ['Ada', 'Bo', 'Cy', 'Di']); const four = ['Ada', 'Bo', 'Cy', 'Di'].map(n => C.listPeople().find((p: any) => p.name === n).id), copy = C.createQuestion({ task: vote('Wer lacht zuerst?', { seconds: 60, points: 400 }) }).id, other = C.createQuestion({ task: vote('Wer lacht zuletzt?') }).id; assert.deepEqual(levels(C, four, [copy, other]), ['alle', 'neu']); end(s.a);
});
test('Sicherung vor der Umstellung: ein vollständiger Stand, nur einmal; Personen reisen mit Export und Import', () => {
  const d = dir(), s = setup(d); play(s.a, s.ref, 'MNOP', ['Ada', 'Bo', 'Cy', 'Di']); const dump = s.a.content.export('all'); end(s.a);
  const db = new DatabaseSync(join(d, 'outplay.db')); db.prepare("DELETE FROM settings WHERE key='sicherung-vor-1.0.0'").run(); db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES('seeded','1')").run(); const n = (db.prepare('SELECT COUNT(*) c FROM questions').get() as any).c; db.close();
  const saved = () => readdirSync(d, { recursive: true }).map(String).filter(f => /vor-1\.0\.0-.*\.db$/.test(f)), before = saved().length; clock.now += 5000; end(open(d)); const l = saved(); assert.equal(l.length, before + 1); clock.now += 5000; end(open(d)); assert.equal(saved().length, before + 1, 'nur einmal');
  const c = new DatabaseSync(join(d, l.sort().at(-1)!), { readOnly: true }); assert.equal((c.prepare('SELECT COUNT(*) c FROM questions').get() as any).c, n); assert.equal((c.prepare('PRAGMA integrity_check').get() as any).integrity_check, 'ok'); c.close();
  const z = open(dir()); z.content.import(JSON.parse(JSON.stringify(dump))); assert.ok(['Ada', 'Bo', 'Cy', 'Di'].every(n => z.content.listPeople().some((p: any) => p.name === n))); end(z);
});
