// Schnellstart-Automatik und stilles Übernehmen vorbereiteter Abende.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Admin, post, startEnv, type TestEnv } from './helpers';
import { MIN_PLAYERS, planEvening, signature, stock, topicGroup, type PlanQuestion } from '../shared/plan';

const envs: TestEnv[] = [];
const mk = async () => { const e = await startEnv({ adminPassword: 'test-admin-pw' }); envs.push(e); const a = new Admin(e); await a.login(); return { e, a }; };
after(async () => { for (const e of envs) await e.close().catch(() => {}); });
const lib = async (a: Admin) => (await a.get('/questions')).data as PlanQuestion[];

test('Schnellstart: hält Dauer, Spielerzahl, Ausschlüsse ein und wiederholt keine Frage', async () => {
  const { a } = await mk(); const qs = await lib(a), by = new Map(qs.map(q => [q.id, q]));
  for (const minutes of [30, 45, 60, 90, 120]) for (const players of [2, 4, 7]) for (const seed of [1, 2, 3, 4]) {
    const p = planEvening(qs, { minutes, players, exclude: ['duel', 'panic'], practice: seed % 2 === 0, seed }), at = `${minutes} min, ${players} Spieler, ${seed}`;
    assert.ok(p.rounds.length >= 2, at); assert.equal(p.rounds.filter(r => r.final).length, 1, at); assert.ok(p.rounds.at(-1)!.final, at);
    const ids = p.rounds.flatMap(r => r.ids), sig = ids.map(i => signature(by.get(i)!.task));
    assert.equal(new Set(sig).size, sig.length, 'doppelte Frage: ' + at); assert.equal(new Set(p.rounds.map(r => r.mode)).size, p.rounds.length, 'Spiel doppelt: ' + at);
    for (const r of p.rounds) { assert.ok(r.ids.length); assert.ok(!['duel', 'panic'].includes(r.mode)); assert.ok(players >= (MIN_PLAYERS[r.mode] ?? 0), at); for (const i of r.ids) assert.equal(by.get(i)!.mode, r.mode); }
    assert.ok(p.minutes <= minutes + 4, `${p.minutes} statt ${at}`); if (minutes <= 90) assert.ok(p.minutes >= minutes - 14, `${p.minutes} statt ${at}`);
  }
});
test('Schnellstart: Themenbereiche fassen die vielen Einzelthemen zusammen', async () => {
  const { a } = await mk(); const qs = await lib(a), by = new Map(qs.map(q => [q.id, q])); assert.deepEqual([topicGroup('Bundesliga-Spitznamen'), topicGroup('Filmtitel'), topicGroup('Geografie'), topicGroup('Oma Erna')], ['Fußball & Sport', 'Film, Musik & Popkultur', 'Orte & Geografie', 'Allgemeinwissen']);
  const p = planEvening(qs, { minutes: 45, players: 4, topics: ['Fußball & Sport'] }); assert.ok(p.rounds.length >= 2); assert.ok(p.rounds.flatMap(r => r.ids).every(i => topicGroup(by.get(i)!.topic) === 'Fußball & Sport'));
});
test('Schnellstart: erklärt fehlende Inhalte statt still zu scheitern', async () => {
  const { a } = await mk(); const qs = await lib(a);
  const none = planEvening(qs, { minutes: 60, players: 4, topics: ['Gibt es nicht'] }); assert.equal(none.rounds.length, 0); assert.match(none.notes.join(' '), /kein Spiel übrig/);
  const few = planEvening(qs.filter(q => ['geo', 'link'].includes(q.mode)), { minutes: 120, players: 4 }); assert.ok(few.rounds.length); assert.match(few.notes.join(' '), /reichen für etwa/); assert.match(few.notes.join(' '), /Zu wenige Fragen für/);
  assert.match(planEvening(qs, { minutes: 60, players: 2 }).notes.join(' '), /ab drei Spielern/);
  assert.ok([...stock(qs).main.values()].flat().every(q => !q.task.practice));
});

const evening = async (a: Admin, minutes = 30) => {
  const plan = planEvening(await lib(a), { minutes, players: 4 }); const show: any[] = [];
  for (const [i, r] of plan.rounds.entries()) { if (r.final) show.push({ k: 'board' }); const c = await a.post('/categories', { title: r.mode, topic: r.mode, icon: '?', color: '#8b5cf6', kind: r.final ? 'final' : 'tile', blurb: 'x', taskIds: r.ids }); assert.equal(c.status, 201, String(i)); show.push({ k: r.final ? 'final' : 'round', cat: c.data.id }); }
  const p = await a.post('/packs', { name: 'Schnell', show, rules: { startCredit: 0, tasksPerMode: 12, format: 'wall', teams: 2 } }); assert.equal(p.status, 201); return p.data;
};
test('Stilles Übernehmen: Entwurf wird spielbar, bestehende Räume bleiben unverändert, Fassungen stapeln sich nicht', async () => {
  const { e, a } = await mk(); const p = await evening(a);
  const s1 = (await a.post(`/packs/${p.id}/sync`)).data; assert.deepEqual([s1.ready, s1.changed, s1.errors], [true, true, []]);
  assert.equal((await a.post(`/packs/${p.id}/sync`)).data.changed, false, 'ohne Änderung keine neue Fassung');
  const pub = (await (await fetch(e.url + '/api/packs')).json() as any[]).find(x => x.id === p.id); assert.equal(pub.format, 'wall'); assert.equal(pub.teams, 2);
  const save = async (name: string) => { const c = (await a.get('/packs/' + p.id)).data; await a.req('PUT', '/packs/' + p.id, { ...c, rules: { ...c.rules, tagline: name }, ifUpdated: c.updated }); return (await a.post(`/packs/${p.id}/sync`)).data; };
  assert.equal((await save('eins')).changed, true); assert.equal((await a.get(`/packs/${p.id}/versions`)).data.length, 1, 'ungenutzte automatische Fassung wird ersetzt');
  const room = (await post(e, '/api/rooms', { pack: p.id })).body; assert.ok(room.code);
  assert.equal((await save('zwei')).changed, true); assert.equal((await a.get(`/packs/${p.id}/versions`)).data.length, 2, 'benutzte Fassung bleibt stehen');
  assert.equal(e.app.content.versionBook(`${p.id}@1`).rules?.tagline, 'eins'); assert.equal(e.app.content.versionBook(`${p.id}@2`).rules?.tagline, 'zwei');
});
test('Stilles Übernehmen: unfertiger Entwurf ersetzt nie den spielbaren Stand', async () => {
  const { a } = await mk(); const p = await evening(a); await a.post(`/packs/${p.id}/sync`);
  const c = (await a.get('/packs/' + p.id)).data; await a.req('PUT', '/packs/' + p.id, { ...c, show: c.show.filter((s: any) => s.k !== 'final'), ifUpdated: c.updated });
  const s = (await a.post(`/packs/${p.id}/sync`)).data; assert.equal(s.ready, false); assert.match(s.errors.join(), /Finale/); assert.equal((await a.get(`/packs/${p.id}/versions`)).data.length, 1);
});
test('Frage in der Bibliothek ändern: nur Abende auf aktuellem Stand ziehen nach, zurückgehaltene Entwürfe nicht', async () => {
  const { e, a } = await mk(); const p = await evening(a); await a.post(`/packs/${p.id}/sync`);
  const cat = (await a.get('/categories/' + p.show[0].cat)).data, qid = cat.taskIds[0]; const edit = async (t: string) => { const q = (await a.get('/questions/' + qid)).data; const r = await a.req('PUT', `/questions/${qid}?sync=1`, { task: { ...q.task, explain: t }, ifUpdated: q.updated }); assert.equal(r.status, 200); };
  const shown = () => { const c = e.app.content.getPack(p.id).currentVersion; return (e.app.content.versionBook(`${p.id}@${c}`).tiles.find(t => t.id === cat.id)!.tasks[0] as any).explain; };
  await edit('Neu eins'); assert.equal(shown(), 'Neu eins');
  const c = (await a.get('/packs/' + p.id)).data; await a.req('PUT', '/packs/' + p.id, { ...c, rules: { ...c.rules, tagline: 'Entwurf' }, ifUpdated: c.updated });
  await edit('Neu zwei'); assert.equal(shown(), 'Neu eins');
});
test('Fester Ablauf: viele Fragen je Spiel sind erlaubt (kein Kachel-Budget), Erklärung ist freiwillig', async () => {
  const { a } = await mk(); const ids: string[] = []; for (let i = 0; i < 9; i++) ids.push((await a.post('/questions', { task: { mode: 'link', prompt: 'Was?', clues: ['a', 'b', 'c', 'd'], answer: 'L' + i, accept: [], clueSeconds: 20, explain: '' } })).data.id);
  const p = await evening(a); await a.req('PUT', '/categories/' + p.show[0].cat, { ...(await a.get('/categories/' + p.show[0].cat)).data, taskIds: ids });
  const s = (await a.post(`/packs/${p.id}/sync`)).data; assert.deepEqual(s.errors, []); assert.ok(s.ready);
});
test('Bewusst gewählte ältere Fassung gilt, bis der Abend wieder geändert wird', async () => {
  const { e, a } = await mk(); const p = await evening(a); await a.post(`/packs/${p.id}/sync`); await post(e, '/api/rooms', { pack: p.id });
  const save = async (t: string) => { const c = (await a.get('/packs/' + p.id)).data; await a.req('PUT', '/packs/' + p.id, { ...c, rules: { ...c.rules, tagline: t }, ifUpdated: c.updated }); return (await a.post(`/packs/${p.id}/sync`)).data; };
  await save('zwei'); await a.post(`/packs/${p.id}/rollback`, { version: 1 }); assert.deepEqual((await a.post(`/packs/${p.id}/sync`)).data.changed, false); assert.equal((await a.get('/packs/' + p.id)).data.currentVersion, 1);
  assert.equal((await save('drei')).changed, true); assert.equal((await a.get('/packs/' + p.id)).data.currentVersion, 3);
});
