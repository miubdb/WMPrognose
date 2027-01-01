// Historie der Spieleabende: Protokoll während der Show, Auswertung danach, Teilnehmer und nachträgliche Korrekturen.
// Alles bleibt in der lokalen Datenbank. Testshows mit virtuellen Spielern werden nie protokolliert.
import type { DatabaseSync } from 'node:sqlite';
import type { Book, Mode, TaskDef } from '../shared/types';
import type { Room } from './model';
import { ApiError, type ContentService } from './content';

const J = <T>(s: string) => JSON.parse(s) as T;
/** Eine Zeile im Ablaufprotokoll. q = Frage/Stufe, phase = Abschnitt der Show, pause = Pause-Taste, hold = Uhr angehalten, net = Handy verbunden/getrennt, boot = Programm neu gestartet, cer = Schritt der Siegerehrung */
export interface Trail { at: number; kind: 'q' | 'phase' | 'pause' | 'hold' | 'net' | 'boot' | 'cer'; d: any }
/** Was nachträglich über einen Abend festgehalten wird. */
export interface ShowMeta { title?: string; kind?: 'real' | 'rehearsal'; /** Spielername im Raum → Person (null = war kein echter Teilnehmer) */ people?: Record<string, string | null>; /** weitere Personen, die die Fragen kennen */ extra?: string[]; confirmed?: number; group?: string | null; /** Frage → gespielt ja/nein (überschreibt die Aufzeichnung) */ marks?: Record<string, boolean>; note?: string }
export interface Person { id: string; name: string; aliases: string[] }
export interface TaskReport { key: string; n: number; text: string; mode: Mode; practice: boolean; status: 'played' | 'skipped' | 'open'; /** Aufzeichnung wurde von Hand geändert */ marked?: boolean; at: number | null; /** von der Ansage bis zur nächsten Frage, ohne Pausen */ secs: number | null; /** Zeit zum Antworten */ open: number | null; points: Record<string, number>; total: Record<string, number>; answers: { pid: string; secs: number | null; text: string }[]; none: string[]; same: string[]; bets: { pid: string; target: string; amount: number; delta: number | null }[] }
export interface GameReport { id: string; title: string; mode: Mode; final: boolean; start: number | null; end: number | null; secs: number | null; pause: number; tasks: TaskReport[]; points: Record<string, number>; total: Record<string, number> }
export interface Report {
  id: string; code: string; title: string; created: number; /** log = mitgeschrieben, rebuilt = aus älteren Daten rekonstruiert, plays = nur die Fragenliste ist erhalten */ source: 'log' | 'rebuilt' | 'plays';
  state: 'done' | 'stopped' | 'running'; start: number | null; end: number | null; total: number | null; pause: number; pauses: { at: number; secs: number }[]; play: number | null; /** lange Strecken ohne jede Aktion und ohne Pause-Taste */ gaps: { at: number; secs: number; where: string }[];
  players: { pid: string; name: string; score: number; rank: number; person: string | null; personName: string | null; suggested: boolean }[]; winners: string[]; games: GameReport[]; other: { k: string; secs: number }[]; extra: { pid: string; points: number; at: number; label: string }[]; start0: Record<string, number>;
  counts: { played: number; skipped: number; practice: number; bets: number }; issues: { at: number | null; text: string; kind: 'net' | 'err' | 'info' }[]; missing: string[]; meta: ShowMeta; groupName: string | null;
}
const GAP = 180_000;
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ß]+/g, ' ').trim();
const clean = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

export class Evenings {
  private last = new Map<string, any>(); private cache = new Map<string, { k: string; r: Report }>();
  constructor(private db: DatabaseSync, private content: ContentService, private now: () => number, private bookOf: (id: string) => Book) {}

  // ---------------------------------------------------------------- Mitschreiben
  private add(show: string, at: number, kind: Trail['kind'], d: any) { this.db.prepare('INSERT INTO trail(show,at,kind,data) VALUES(?,?,?,?)').run(show, at, kind, JSON.stringify(d)); }
  static id(room: Room) { return `${room.code}@${room.createdAt}`; }
  /** Nach jeder Zustandsänderung: hält nur fest, was sich gegenüber dem letzten Blick geändert hat. */
  watch(room: Room, live: Set<string>, now: number) {
    if (room.test || room.phase === 'lobby') return;
    const id = Evenings.id(room), r = room.phase === 'round' ? room.round : null, was = this.last.get(id);
    const cur = { phase: room.phase, q: r ? `${r.tileId}#${r.taskIndex}#${r.attempt}#${r.stage}` : '', pause: room.showPaused, hold: room.frozen && !room.showPaused, cer: room.ceremonyStep, net: Object.fromEntries(room.players.filter(p => !p.removed).map(p => [p.id, live.has(room.code + ':' + p.id)])) as Record<string, boolean> };
    this.last.set(id, cur);
    if (!was) { if (this.db.prepare('SELECT 1 FROM trail WHERE show=? LIMIT 1').get(id)) this.add(id, now, 'boot', {}); else for (const [pid, on] of Object.entries(cur.net)) if (!on) this.add(id, now, 'net', { pid, on }); }
    if (was?.phase !== cur.phase) this.add(id, now, 'phase', { p: cur.phase });
    if (r && was?.q !== cur.q) this.add(id, now, 'q', { k: `${r.tileId}#${r.taskIndex}`, st: r.stage });
    if (!!was?.pause !== cur.pause) this.add(id, now, 'pause', { on: cur.pause });
    if (!!was?.hold !== cur.hold) this.add(id, now, 'hold', { on: cur.hold });
    if (cur.phase === 'ceremony' && was?.cer !== cur.cer) this.add(id, now, 'cer', { n: cur.cer });
    if (was) for (const [pid, on] of Object.entries(cur.net)) if (was.net[pid] !== undefined && was.net[pid] !== on) this.add(id, now, 'net', { pid, on });
  }

  // ---------------------------------------------------------------- Personen
  people(): Person[] { return (this.db.prepare('SELECT * FROM people ORDER BY name COLLATE NOCASE').all() as any[]).map(p => ({ id: p.id, name: p.name, aliases: J<{ aliases?: string[] }>(p.data).aliases ?? [] })); }

  // ---------------------------------------------------------------- Abende
  private metaOf(id: string): ShowMeta { const r = this.db.prepare('SELECT data FROM shows WHERE id=?').get(id) as any; return r ? J<ShowMeta>(r.data) : {}; }
  private roomOf(id: string): { room: Room; updated: number } | null { const r = this.db.prepare('SELECT json,updated FROM rooms WHERE code=?').get(id.split('@')[0]) as any; if (!r) return null; const room = J<Room>(r.json); return Evenings.id(room) === id ? { room, updated: r.updated } : null; }
  /** Alle echten Abende: gestartete Räume und frühere, von denen nur noch die Fragenliste da ist. */
  private ids(): string[] {
    const out = new Set<string>();
    for (const r of this.db.prepare("SELECT code, json_extract(json,'$.createdAt') c, json_extract(json,'$.test') t, json_extract(json,'$.phase') p FROM rooms").all() as any[]) if (!r.t && r.p !== 'lobby') out.add(`${r.code}@${r.c}`);
    for (const r of this.db.prepare('SELECT DISTINCT substr(id,1,instr(id,\'#\')-1) s FROM plays').all() as any[]) if (/@\d+$/.test(r.s)) out.add(r.s);
    return [...out];
  }
  list() {
    return this.ids().map(id => this.report(id)).filter(r => r.players.length && (r.counts.played || r.state === 'running' || r.start)).sort((a, b) => b.created - a.created)
      .map(r => ({ id: r.id, title: r.title, kind: r.meta.kind ?? 'real', created: r.created, start: r.start, end: r.end, total: r.total, play: r.play, pause: r.pause, state: r.state, source: r.source, games: r.games.filter(g => g.tasks.some(t => t.status === 'played')).length, played: r.counts.played, players: r.players.map(p => p.personName ?? p.name), winners: r.winners, confirmed: !!r.meta.confirmed, group: r.groupName }));
  }
  report(id: string): Report {
    const rm = this.roomOf(id), meta = this.metaOf(id), people = this.people(), plays = this.db.prepare("SELECT * FROM plays WHERE id LIKE ? ESCAPE '\\' ORDER BY at").all(id.replace(/[%_\\]/g, '\\$&') + '#%') as any[];
    if (!rm && !plays.length) throw new ApiError(404, 'Diesen Abend gibt es nicht');
    const key = JSON.stringify([rm?.updated, meta, people, plays.length, plays.at(-1)?.at]), hit = this.cache.get(id); if (hit?.k === key) return hit.r;
    const r = rm ? this.analyse(rm.room, rm.updated, plays, meta) : this.fromPlays(id, plays, meta); this.finish(r, people);
    this.cache.set(id, { k: key, r }); return r;
  }
  /** Spieler den bekannten Personen zuordnen: festgelegt, sonst Vorschlag über Name und frühere Namen. */
  private finish(r: Report, people: Person[]) {
    const by = new Map(people.flatMap(p => [p.name, ...p.aliases].map(n => [n.toLowerCase(), p] as const)));
    for (const p of r.players) { const set = r.meta.people?.[p.name], auto = by.get(p.name.toLowerCase()); p.person = set === null ? null : (set && people.some(x => x.id === set) ? set : auto?.id) ?? null; p.suggested = set === undefined; p.personName = people.find(x => x.id === p.person)?.name ?? null; }
    const g = r.meta.group === undefined ? undefined : r.meta.group === null ? null : (this.db.prepare('SELECT name FROM groups WHERE id=?').get(r.meta.group) as any)?.name ?? null; if (g !== undefined) r.groupName = g;
    if (r.meta.title) r.title = r.meta.title;
  }
  private titleOf(bookId?: string) { const id = (bookId ?? '').split('@')[0]; return ((this.db.prepare('SELECT data FROM packs WHERE id=?').get(id) as any)?.data && J<{ name: string }>((this.db.prepare('SELECT data FROM packs WHERE id=?').get(id) as any).data).name) || 'Spieleabend'; }

  private fromPlays(id: string, plays: any[], meta: ShowMeta): Report {
    const names = [...new Set(plays.flatMap(p => J<string[]>(p.players)))], games: GameReport[] = [];
    for (const p of plays) { const [, tile, i] = /^[^#]+#(.+)#(\d+)$/.exec(p.id) ?? [], k = `${tile}#${i}`; let g = games.find(x => x.id === tile); if (!g) games.push(g = { id: tile, title: this.catTitle(tile), mode: p.mode, final: false, start: p.at, end: p.at, secs: null, pause: 0, tasks: [], points: {}, total: {} }); g.end = p.at; g.tasks.push({ key: k, n: Number(i) + 1, text: p.text, mode: p.mode, practice: !!p.practice, status: 'played', at: p.at, secs: null, open: null, points: {}, total: {}, answers: [], none: [], same: [], bets: [] }); }
    for (const g of games) for (const t of g.tasks) if (meta.marks?.[t.key] === false) { t.status = 'skipped'; t.marked = true; }
    const all = games.flatMap(g => g.tasks), c = (f: (t: TaskReport) => boolean) => all.filter(f).length;
    return { id, code: id.split('@')[0], title: this.titleOf(plays[0]?.pack), created: Number(id.split('@')[1]), source: 'plays', state: 'stopped', start: plays[0].at, end: plays.at(-1)!.at, total: null, pause: 0, pauses: [], play: null, gaps: [], players: names.map((n, i) => ({ pid: n, name: n, score: 0, rank: i + 1, person: null, personName: null, suggested: true })), winners: [], games, other: [], extra: [], start0: {}, counts: { played: c(t => t.status === 'played' && !t.practice), skipped: c(t => t.status === 'skipped'), practice: c(t => t.practice), bets: 0 }, issues: [], missing: ['Von diesem Abend ist nur noch die Liste der gespielten Fragen erhalten. Punkte und Zeiten wurden von früheren Versionen nach zwei Wochen gelöscht.'], meta, groupName: plays[0].group_name };
  }
  private catTitle(id: string) { const r = this.db.prepare('SELECT data FROM categories WHERE id=?').get(id) as any; return r ? J<{ title: string }>(r.data).title : 'Spiel'; }

  /** Ablauf aus den Daten früherer Versionen: Tastendrücke des Showmasters, Zeitpunkt jeder Auflösung und das kurze Raumprotokoll. */
  private rebuild(room: Room, ev: Ev[], plays: any[], book: Book): Trail[] {
    const out: Trail[] = [], put = (at: number, kind: Trail['kind'], d: any) => out.push({ at, kind, d }), host = ev.filter(e => e.host && e.ok), log = room.log ?? [], tasks = new Set(book.tiles.flatMap(t => t.tasks.map((_, i) => `${t.id}#${i}`)));
    const start = host.find(e => e.a.k === 'h.startShow')?.at ?? log.find(l => l.text === 'Show gestartet')?.at; if (start) put(start, 'phase', { p: 'intro' });
    const reveals = plays.map(p => ({ at: p.at as number, k: String(p.id).replace(/^[^#]+#/, '') })).filter(x => tasks.has(x.k));
    const starts = [...log.filter(l => /^Aufgabe \d+ gestartet$/.test(l.text)).map(l => l.at), ...host.filter(e => e.a.k === 'h.begin').map(e => e.at)].sort((a, b) => a - b), moves = host.filter(e => ['h.introDone', 'h.next', 'h.skipTask', 'h.skipTile', 'h.skipPractice', 'h.continue'].includes(e.a.k)); let prev = start ?? 0;
    for (const r of reveals) {
      const mv = moves.filter(e => e.at > prev && e.at < r.at), first = mv[0], st = starts.filter(t => t > prev && t <= r.at).at(-1), board = mv.filter(e => e.a.k === 'h.continue' && e.at <= (st ?? r.at)).at(-1), intro = board ?? mv.filter(e => e.at <= (st ?? r.at)).at(-1);
      if (board && first && first !== board) put(first.at, 'phase', { p: 'scoreboard' });
      if (intro) put(intro.at, 'q', { k: r.k, st: 'intro' }); if (st) put(st, 'q', { k: r.k, st: 'open' }); put(r.at, 'q', { k: r.k, st: 'reveal' }); prev = r.at;
    }
    const cer = host.filter(e => e.a.k === 'h.ceremonyNext'), lastNext = host.filter(e => e.a.k === 'h.next' && e.at >= prev)[0], end = host.filter(e => e.a.k === 'h.end').at(-1);
    if (lastNext && (cer.length || room.phase === 'ceremony' || room.phase === 'ended')) put(lastNext.at, 'phase', { p: 'ceremony' }); cer.forEach((e, i) => put(e.at, 'cer', { n: Math.min(i + 1, room.ceremonyStep || i + 1) })); if (end && room.phase === 'ended') put(end.at, 'phase', { p: 'ended' });
    let paused = false; for (const e of host) if (e.a.k === 'h.showPause' && !!e.a.paused !== paused) { paused = !!e.a.paused; put(e.at, 'pause', { on: paused }); } else if (e.a.k === 'h.pause') put(e.at, 'hold', { on: !!e.a.paused });
    return out.sort((a, b) => a.at - b.at);
  }

  private analyse(room: Room, updated: number, plays: any[], meta: ShowMeta): Report {
    const id = Evenings.id(room), book = this.bookOf(room.bookId ?? 'legacy'), ev = this.events(room), own = (this.db.prepare('SELECT at,kind,data FROM trail WHERE show=? ORDER BY id').all(id) as any[]).map<Trail>(t => ({ at: t.at, kind: t.kind, d: J(t.data) }));
    const logged = own.some(t => t.kind === 'phase' && t.d.p === 'intro'), rebuilt = logged ? [] : this.rebuild(room, ev, plays, book).filter(t => !own.length || t.at < own[0].at), tr = [...rebuilt, ...own], ps = room.players.filter(p => !p.removed), name = (pid: string) => ps.find(p => p.id === pid)?.name ?? '?';
    const start = tr.find(t => t.kind === 'phase' && t.d.p === 'intro')?.at ?? tr[0]?.at ?? null, over = room.phase === 'ended' || room.phase === 'ceremony';
    const cers = tr.filter(t => t.kind === 'cer'), top = Math.max(0, ...cers.map(c => c.d.n)), lastEv = ev.at(-1)?.at ?? updated;
    const end = !start ? null : over ? cers.find(c => c.d.n === top)?.at ?? tr.filter(t => t.kind === 'phase' && ['ceremony', 'ended'].includes(t.d.p))[0]?.at ?? lastEv : Math.max(lastEv, tr.at(-1)?.at ?? 0);
    const state: Report['state'] = over ? 'done' : this.now() - updated < 2 * 3600_000 ? 'running' : 'stopped';
    // Pausen und angehaltene Uhr als Zeitspannen
    const spans = (k: 'pause' | 'hold') => { const o: [number, number][] = []; let on: number | null = null; for (const t of tr) { if (t.kind !== k) continue; if (t.d.on && on === null) on = t.at; else if (!t.d.on && on !== null) { o.push([on, t.at]); on = null; } } if (on !== null && end && end > on) o.push([on, end]); return o; };
    const pz = spans('pause'), hz = spans('hold'), cut = (a: number, b: number, l: [number, number][]) => l.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0), net = (a: number, b: number) => Math.max(0, b - a - cut(a, b, pz)), sec = (ms: number) => Math.round(ms / 1000);
    // Abschnitte: jede Zeile q/phase gilt bis zur nächsten
    const marks = tr.filter(t => t.kind === 'q' || t.kind === 'phase'), seg: { a: number; b: number; k: string; st: string; p: string }[] = []; let phase = '';
    marks.forEach((t, i) => { if (t.kind === 'phase') phase = t.d.p; const nx = marks.slice(i + 1).find(x => x.at > t.at || x.kind === 'q' || t.kind === 'q')?.at ?? end ?? t.at, same = marks[i + 1]?.at === t.at && marks[i + 1]?.kind === 'q' && t.kind === 'phase'; if (!same) seg.push({ a: t.at, b: Math.max(t.at, Math.min(nx, end ?? nx)), k: t.kind === 'q' ? t.d.k : '', st: t.kind === 'q' ? t.d.st : '', p: t.kind === 'q' ? 'round' : phase }); });
    const LIVE = ['view', 'open', 'look', 'bet'], sumSeg = (f: (s: typeof seg[number]) => boolean) => { const l = seg.filter(f); return l.length ? sec(l.reduce((x, s) => x + net(s.a, s.b), 0)) : null; };
    const played = new Set(plays.map(p => String(p.id).replace(/^[^#]+#/, ''))), prac = (t: TaskDef) => !!t.practice, run: Record<string, number> = Object.fromEntries(ps.map(p => [p.id, 0])), started = new Set(seg.map(s => s.k.replace(/#\d+$/, '')));
    for (const e of room.scoreLog) if (e.key === 'start' && e.pid in run) run[e.pid] += e.applied; const start0 = { ...run }, done = new Set<number>();
    const plan = [...room.plan.filter(s => s.startsWith('tile:')).map(s => s.slice(5)), ...[...started].filter(x => x)], order = [...new Set(plan)].map(t => book.tiles.find(x => x.id === t)).filter(t => !!t), at0 = (t: string) => seg.find(s => s.k.startsWith(t + '#'))?.a ?? Infinity;
    if (order.every(t => at0(t.id) < Infinity)) order.sort((a, b) => at0(a.id) - at0(b.id));
    const games = order.map<GameReport>(tile => {
      const mine = seg.filter(s => s.k.startsWith(tile.id + '#')), a = mine[0]?.a ?? null, b = mine.at(-1)?.b ?? null, pts: Record<string, number> = Object.fromEntries(ps.map(p => [p.id, 0]));
      const tasks = tile.tasks.map<TaskReport>((t, i) => {
        const k = `${tile.id}#${i}`, rec = played.has(k), mk = meta.marks?.[k], did = mk ?? rec, rid = new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}#\\d+$`), sc: Record<string, number> = {}, bets: TaskReport['bets'] = [], ans = new Map<string, { at: number; text: string }>();
        for (const e of room.scoreLog) if (e.key === k && e.pid in run) { sc[e.pid] = (sc[e.pid] ?? 0) + e.applied; run[e.pid] += e.applied; pts[e.pid] += e.applied; }
        for (const e of ev) if (e.pid && e.ok && e.a.k === 'submit' && rid.test(e.a.rid ?? '') && e.pid in run) {
          if (t.mode === 'estimate' && e.a.st === 'bet') { const x = Number(e.a.payload?.amount) || 0, old = bets.findIndex(y => y.pid === e.pid); if (old >= 0) bets.splice(old, 1); if (x > 0) bets.push({ pid: e.pid, target: String(e.a.payload?.target ?? ''), amount: x, delta: prac(t) ? null : room.scoreLog.find(s => s.key === k && s.pid === e.pid && /^Einsatz (gewonnen|verloren)/.test(s.label))?.applied ?? null }); }
          else if (!ans.has(e.pid) || e.a.st === 'open') ans.set(e.pid, { at: e.at, text: say(t, e.a.payload, name) });
        }
        const op = mine.filter(s => s.k === k && (s.st === 'open' || s.st === 'bet')), answers = [...ans].map(([pid, x]) => { const s = op.filter(o => o.a <= x.at).at(-1); return { pid, text: x.text, secs: s ? Math.round((x.at - s.a - cut(s.a, x.at, pz) - cut(s.a, x.at, hz)) / 100) / 10 : null }; });
        const cnt = new Map<string, number>(); if (t.mode === 'unique') for (const x of ans.values()) if (norm(x.text)) cnt.set(norm(x.text), (cnt.get(norm(x.text)) ?? 0) + 1);
        return { key: k, n: i + 1, text: textOf(t), mode: t.mode, practice: prac(t), status: did ? 'played' : over || mine.some(s => Number(s.k.split('#').at(-1)) > i) || a !== null && at0(tile.id) < Infinity && seg.at(-1) !== mine.at(-1) ? 'skipped' : 'open', ...(mk !== undefined && mk !== rec ? { marked: true } : {}), at: mine.find(s => s.k === k)?.a ?? plays.find(p => p.id === `${id}#${k}`)?.at ?? null, secs: sumSeg(s => s.k === k), open: sumSeg(s => s.k === k && LIVE.includes(s.st)), points: sc, total: { ...run }, answers, none: did && ans.size ? ps.filter(p => !ans.has(p.id)).map(p => p.id) : [], same: [...ans].filter(([, x]) => (cnt.get(norm(x.text)) ?? 0) > 1).map(([pid]) => pid), bets };
      });
      if (b) for (const e of room.scoreLog) if (e.key === 'manual' && e.pid in run && !done.has(e.id) && e.at <= b) { done.add(e.id); run[e.pid] += e.applied; }
      return { id: tile.id, title: tile.title, mode: tile.tasks[0]?.mode, final: tile.kind === 'final', start: a, end: b, secs: sumSeg(s => s.k.startsWith(tile.id + '#')), pause: a && b ? sec(cut(a, b, pz)) : 0, tasks, points: pts, total: { ...run } };
    });
    const sorted = ps.slice().sort((x, y) => y.score - x.score), rank = (s: number) => 1 + ps.filter(p => p.score > s).length, pause = sec(pz.reduce((s, [a, b]) => s + b - a, 0)), all = games.flatMap(g => g.tasks);
    // Lange Strecken ohne jede Aktion, in denen die Pause-Taste nicht gedrückt war
    const dots = [...new Set([...tr.map(t => t.at), ...ev.map(e => e.at)])].filter(t => start && end && t >= start && t <= end).sort((a, b) => a - b), gaps: Report['gaps'] = [];
    dots.forEach((t, i) => { const n = dots[i + 1]; if (!n || net(t, n) < GAP) return; const s = seg.find(x => x.a <= t && x.b >= n) ?? seg.filter(x => x.a <= t).at(-1), g = games.find(x => s?.k.startsWith(x.id + '#')); gaps.push({ at: t, secs: sec(net(t, n)), where: g ? g.title : s?.p === 'scoreboard' ? 'Zwischenstand' : s?.p === 'ceremony' ? 'Siegerehrung' : 'zwischen den Spielen' }); });
    return {
      id, code: room.code, title: this.titleOf(room.bookId), created: room.createdAt, source: logged ? 'log' : 'rebuilt', state, start, end, total: start && end ? sec(end - start) : null, pause, pauses: pz.map(([a, b]) => ({ at: a, secs: sec(b - a) })), play: start && end ? sec(end - start) - pause : null, gaps: gaps.sort((a, b) => b.secs - a.secs).slice(0, 12),
      players: sorted.map(p => ({ pid: p.id, name: p.name, score: p.score, rank: rank(p.score), person: null, personName: null, suggested: true })), winners: state === 'done' ? sorted.filter(p => p.score === sorted[0].score).map(p => p.name) : [], games,
      other: ([['Eröffnung', 'intro'], ['Spielwand', 'wall'], ['Zwischenstände', 'scoreboard'], ['Siegerehrung', 'ceremony']] as const).flatMap(([t, p]) => { const s = sumSeg(x => x.p === p && !x.k); return s ? [{ k: t, secs: s }] : []; }),
      extra: room.scoreLog.filter(e => e.key === 'manual' && e.pid in run).map(e => ({ pid: e.pid, points: e.applied, at: e.at, label: e.label })), start0,
      counts: { played: all.filter(t => t.status === 'played' && !t.practice).length, skipped: all.filter(t => t.status === 'skipped' && !t.practice).length, practice: all.filter(t => t.status === 'played' && t.practice).length, bets: all.filter(t => !t.practice).reduce((s, t) => s + t.bets.length, 0) },
      issues: this.issues(room, ev, tr, name, logged), missing: logged ? [] : ['Verbindungsabbrüche der Handys: Das hat die damalige Version nicht aufgezeichnet.', 'Unterbrechungen ohne Pause-Taste: Sie stehen unter „Auffälligkeiten“ als lange Strecken ohne Aktion. Was in dieser Zeit war, ist nicht gespeichert.', 'Beginn einzelner Fragen: Er stammt aus dem Raumprotokoll und den Tastendrücken. Das ist auf wenige Sekunden genau.'], meta, groupName: room.group?.name ?? null,
    };
  }
  private events(room: Room): Ev[] { return (this.db.prepare('SELECT at,actor,action,result FROM events WHERE room=? AND at>=? ORDER BY id').all(room.code, room.createdAt) as any[]).map(e => { const res = e.result ? J<any>(e.result) : {}; return { at: e.at, host: e.actor === 'host', pid: String(e.actor).startsWith('player:') ? String(e.actor).slice(7) : '', a: J<any>(e.action) ?? {}, ok: !!res.ok && !res.dup, dup: !!res.dup, err: res.err as string | undefined }; }); }
  private issues(room: Room, ev: Ev[], tr: Trail[], name: (pid: string) => string, logged: boolean): Report['issues'] {
    const out: Report['issues'] = [];
    for (const t of tr) if (t.kind === 'boot') out.push({ at: t.at, kind: 'err', text: 'JANIQUIZITION wurde während der Show neu gestartet.' });
    for (const p of room.players) { let off: number | null = null, n = 0, ms = 0, first = 0; for (const t of tr) if (t.kind === 'net' && t.d.pid === p.id) { if (!t.d.on && off === null) off = t.at; else if (t.d.on && off !== null) { if (t.at - off >= 3000) { n++; ms += t.at - off; first ||= off; } off = null; } } if (n) out.push({ at: first, kind: 'net', text: `${p.name}: ${n}-mal getrennt, zusammen ${Math.round(ms / 1000)} s ohne Verbindung. Auch ein gesperrtes Handy zählt als getrennt.` }); }
    for (const l of room.log ?? []) if (/wiederhergestellt|freigegeben|neu gestartet|übernommen/.test(l.text)) out.push({ at: l.at, kind: 'info', text: l.text });
    for (const e of ev) if (e.err === 'server_error') out.push({ at: e.at, kind: 'err', text: `Interner Fehler bei einer Aktion von ${e.pid ? name(e.pid) : 'der Moderation'}.` });
    const rej = new Map<string, { n: number; at: number }>(); for (const e of ev) if (e.pid && e.err && REJ[e.err] && e.a.k === 'submit') { const k = `${name(e.pid)}|${e.err}`, x = rej.get(k); rej.set(k, { n: (x?.n ?? 0) + 1, at: x?.at ?? e.at }); }
    for (const [k, x] of rej) { const [who, err] = k.split('|'); out.push({ at: x.at, kind: 'info', text: `${who}: ${x.n}-mal ${REJ[err]}` }); }
    void logged; return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  }

  // ---------------------------------------------------------------- Nachträglich ändern
  update(id: string, raw: any): Report {
    const r = this.report(id), m = this.metaOf(id), ppl = new Set(this.people().map(p => p.id)), pid = (x: unknown) => (x === null ? null : ppl.has(String(x)) ? String(x) : undefined);
    if (raw.title !== undefined) { const t = clean(raw.title, 60); if (t) m.title = t; else delete m.title; }
    if (raw.note !== undefined) m.note = clean(raw.note, 500) || undefined;
    if (raw.kind === 'real' || raw.kind === 'rehearsal') m.kind = raw.kind;
    if (raw.people && typeof raw.people === 'object') { m.people = { ...m.people }; for (const p of r.players) if (p.name in raw.people) { const v = pid(raw.people[p.name]); if (v !== undefined) m.people[p.name] = v; } }
    if (Array.isArray(raw.extra)) m.extra = [...new Set<string>(raw.extra.map(String))].filter(x => ppl.has(x)).slice(0, 30);
    if (raw.group !== undefined) { const g = raw.group === null || raw.group === '' ? null : this.content.listGroups().find(x => x.id === raw.group)?.id; if (g === undefined) throw new ApiError(422, 'Diese Gruppe gibt es nicht'); m.group = g; }
    if (raw.confirm === true) { m.people = { ...m.people }; for (const p of r.players) if (m.people[p.name] === undefined) m.people[p.name] = p.person; m.confirmed = this.now(); }
    if (raw.confirm === false) delete m.confirmed;
    if (raw.marks && typeof raw.marks === 'object') {
      const rm = this.roomOf(id), all = new Map(r.games.flatMap(g => g.tasks.map(t => [t.key, { g, t }] as const))); m.marks = { ...m.marks };
      for (const [k, v] of Object.entries(raw.marks)) {
        const x = all.get(k); if (!x) continue; const row = this.db.prepare('SELECT 1 FROM plays WHERE id=?').get(`${id}#${k}`);
        if (v === true && !row && rm) { const tile = this.bookOf(rm.room.bookId ?? 'legacy').tiles.find(t => t.id === x.g.id); if (tile) { this.content.recordPlay({ room: id, tile, taskIndex: x.t.n - 1, pack: rm.room.bookId ?? '', group: rm.room.group, players: r.players.map(p => p.name), at: x.t.at ?? r.end ?? r.created }); this.db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').run(`play:${id}#${k}`, 'manual'); } }
        m.marks[k] = v === true;
      }
    }
    this.save(id, m); return this.report(id);
  }
  private save(id: string, m: ShowMeta) { const t = this.now(); this.db.prepare('INSERT INTO shows(id,code,created,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated').run(id, id.split('@')[0], Number(id.split('@')[1]) || t, JSON.stringify(m), t); this.cache.delete(id); }

  // ---------------------------------------------------------------- Zeiten für die Dauerprognose
  /** Gemessene Sekunden je Frage (ohne Pausen) aus echten, mitgeschriebenen Abenden; dazu der Rahmen: Eröffnung, Zwischenstand, Siegerehrung, Spielwechsel. */
  pace(): Record<string, { n: number; secs: number }> {
    const by: Record<string, number[]> = {}, put = (k: string, v: number | null, lo: number, hi: number) => { if (v !== null && v >= lo && v <= hi) (by[k] ??= []).push(v); };
    for (const id of this.ids()) { const r = this.report(id); if (r.meta.kind === 'rehearsal' || r.source === 'plays') continue; for (const g of r.games) for (const t of g.tasks) if (t.status === 'played' && !t.practice) put(t.mode, t.secs, 15, 420); for (const o of r.other) if (o.k === 'Eröffnung') put('#intro', o.secs, 5, 600); else if (o.k === 'Siegerehrung') put('#ceremony', o.secs, 10, 900); else if (o.k === 'Zwischenstände') { const n = r.games.filter(g => g.start).length; put('#board', n ? o.secs / n : null, 3, 300); } }
    const med = (a: number[]) => { const s = a.slice(-40).sort((x, y) => x - y); return Math.round(s[s.length >> 1]); };
    return { ...this.content.pace(), ...Object.fromEntries(Object.entries(by).map(([k, a]) => [k, { n: Math.min(40, a.length), secs: med(a) }])) };
  }

  // ---------------------------------------------------------------- Export
  csv(id: string): string {
    const r = this.report(id), q = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) || /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `"${/^[=+\-@]/.test(s) ? "'" : ''}${s.replace(/"/g, '""')}"` : s; }, L: unknown[][] = [], clock = (t: number | null) => (t ? new Date(t).toLocaleString('de-DE') : ''), ps = r.players;
    L.push(['Spieleabend', r.title], ['Start', clock(r.start)], ['Ende', clock(r.end)], ['Gesamtdauer in s', r.total], ['davon Pause in s', r.pause], ['Herkunft der Zeiten', { log: 'mitgeschrieben', rebuilt: 'aus gespeicherten Daten rekonstruiert', plays: 'nur Fragenliste erhalten' }[r.source]], [], ['Platz', 'Name', 'Punkte'], ...ps.map(p => [p.rank, p.personName ?? p.name, p.score]), [], ['Spiel', 'Frage', 'Text', 'Status', 'Uhrzeit', 'Dauer in s', 'Antwortzeit in s', ...ps.flatMap(p => [`${p.name}: Antwort`, `${p.name}: Sekunden`, `${p.name}: Punkte`, `${p.name}: Stand`])]);
    for (const g of r.games) for (const t of g.tasks) L.push([g.title, t.practice ? 'Probe' : t.n - g.tasks.filter(x => x.practice && x.n < t.n).length, t.text, { played: 'gespielt', skipped: 'nicht gespielt', open: 'offen' }[t.status], clock(t.at), t.secs, t.open, ...ps.flatMap(p => { const a = t.answers.find(x => x.pid === p.pid); return [a?.text, a?.secs, t.points[p.pid] ?? 0, t.total[p.pid]]; })]);
    return '﻿' + L.map(l => l.map(q).join(';')).join('\r\n') + '\r\n';
  }
}
interface Ev { at: number; host: boolean; pid: string; a: any; ok: boolean; dup: boolean; err?: string }
const REJ: Record<string, string> = { closed: 'zu spät abgegeben', invalid: 'eine ungültige Eingabe', not_enough_points: 'mehr gesetzt als erlaubt', stale: 'eine Eingabe zur vorigen Frage', wrong_step: 'zu spät für die Karte', session_replaced: 'von einem abgemeldeten Gerät gesendet' };
export const textOf = (t: any): string => String((t.mode === 'twist' ? t.twisted : t.mode === 'link' || t.mode === 'pixel' || t.mode === 'sound' ? t.answer : t.mode === 'impostor' ? `${t.prompt}: ${t.word}` : t.prompt) || t.prompt || '').slice(0, 200);
/** Abgegebene Antwort in Kurzform, soweit sie sich in einem Satz sagen lässt. */
function say(t: TaskDef, p: any, name: (pid: string) => string): string {
  const x = p ?? {}, n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString('de-DE') : String(v ?? ''));
  if (t.mode === 'estimate') return x.value !== undefined ? n(x.value) : ''; if (t.mode === 'corridor') return x.low !== undefined ? `${n(x.low)} bis ${n(x.high)}` : '';
  if (typeof x.answer === 'string') return x.answer.slice(0, 80); if (typeof x.final === 'string') return x.final.slice(0, 80); if (typeof x.lie === 'string') return x.lie.slice(0, 80); if (typeof x.clue === 'string') return x.clue.slice(0, 80);
  if (t.mode === 'vote' && x.target) return x.target === 'host' ? 'Moderator' : name(String(x.target)); return '';
}
