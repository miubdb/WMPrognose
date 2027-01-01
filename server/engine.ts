// Autoritative Spiel-Engine: State-Machine, Aktionen, Wertung, Sichten.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type {
  Book, Action, Avatar, PlayerPublic, Phase, RoundView, ScoreEntry, TaskDef, TileDef, TileView, View, Flow, ShowFormat, PickRule, TeamView,
} from '../shared/types';
import { AVATAR_LIMITS } from '../shared/types';
import { applyClamped } from '../shared/scoring';
import { BRAND_NAME } from '../shared/brand';
import { mediaToken } from './newmodes2';
import { expandShowSteps, hashSeed, rng, shuffled } from '../shared/util';
import type { PlanStep, PlayerRec, Room, RoundState } from './model';
import { matchMix, MODES, type Audience, type Ctx } from './modes';
import { buzzHost, buzzTick, buzzView, BUZZER_MODES, judge } from './buzzer';
import { hiloImage } from './hilo';
import { lineupHost, lineupImage } from './lineup';
import { BOT_NAMES, botTick } from './bots';
import { normalizeBuzzer } from '../shared/validate';
import { SCENES } from '../shared/scenes';

export type { Book };
export type BookSource = Book | ((bookId: string) => Book);
export type Actor = { role: 'tv' | 'host' | 'player'; pid?: string };
export type ActResult = { ok: true; dup?: boolean; info?: any } | { ok: false; err: string };

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randCode = (n: number) => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join('');
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const MAX_PLAYERS = 8;
const MAX_LOG = 150;
const MAX_PROCESSED = 600;
/** Kurze Ankündigung vor Folgefragen, Atempause vor der automatischen Auflösung, längste Wartezeit auf ladende Karten. */
export const QUICK_START = 2500, AUTO_REVEAL = 1200, MAP_WAIT = 10_000;

export const DEFAULT_PLAN: PlanStep[] = ['wall', 'wall', 'wall', 'board', 'surprise', 'board', 'wall', 'wall', 'wall', 'board', 'final'];

/** Startoptionen eines Raums. */
export interface RoomOpts { format?: ShowFormat; pickRule?: PickRule; auto?: boolean; noPractice?: boolean; teams?: number; /** Zahl virtueller Mitspieler; > 0 = Testshow */ bots?: number; group?: { id: string; name: string } }
export const TEAM_NAMES = ['Team Gold', 'Team Blau', 'Team Grün', 'Team Pink'];
/** Rücknehmbare Schritte des Showmasters (mit verständlicher Bezeichnung für das Handy). */
const UNDO_LABEL: Record<string, string> = {
  'h.introDone': 'Eröffnung beendet', 'h.pick': 'Spielwahl', 'h.begin': 'Frage gestartet', 'h.lock': 'Antworten geschlossen', 'h.reveal': 'Auflösung', 'h.next': 'Nächste Frage', 'h.continue': 'Zwischenstand beendet',
  'h.adjust': 'Punkte geändert', 'h.mark': 'Bewertung geändert', 'h.judge': 'Antwort gewertet', 'h.buzz': 'Buzzer gesteuert', 'h.review': 'Antwort geprüft', 'h.skipTask': 'Frage übersprungen', 'h.skipTile': 'Runde übersprungen',
  'h.restartTask': 'Frage neu gestartet', 'h.ceremonyNext': 'Siegerehrung weiter', 'h.backToWall': 'Zurück zur Spielwand', 'h.end': 'Show beendet', 'h.startShow': 'Show gestartet', 'h.scoreboard': 'Zwischenstand gezeigt', 'h.skipPractice': 'Proberunde übersprungen', 'h.turn': 'Zug geändert', 'h.more': 'Auflösung weiter',
};
const UNDO_MAX = 25;
const SNAP_SKIP = new Set(['players', 'processed', 'processedOrder', 'log', 'seq', 'code', 'hostKeyHash', 'hostPin', 'hostPinHash', 'deskKeys', 'mix', 'sound', 'music', 'reduced', 'teams', 'auto', 'soundTest', 'nextPlayerNo', 'showPaused', 'frozen']);
interface UndoStep { label: string; at: number; snap: string; frozen: boolean; spot: string }

export class Engine {
  private undo = new WeakMap<Room, UndoStep[]>();
  constructor(public src: BookSource) {}
  /** Wird nach jeder Auflösung gerufen (nicht bei Testshows): Grundlage der Fragenhistorie. */
  onPlayed?: (room: Room, tile: TileDef, taskIndex: number, now: number) => void;
  /** Fester Inhaltsstand des Raums (Paketversion) – ändert sich nach Raumerstellung nie. */
  bk(room: Room): Book { return typeof this.src === 'function' ? this.src(room.bookId ?? 'legacy') : this.src; }

  // ---------------------------------------------------------------- Räume
  /** Ablaufplan der festen Show aus dem Paket (Runden → 'tile:<id>', Zwischenstände → 'board'). */
  static showPlan(book: Book): PlanStep[] {
    return expandShowSteps(book.show ?? [], book.rules).map(s => (s.k === 'board' ? 'board' : (`tile:${s.cat}` as PlanStep)));
  }
  newRoom(code: string, now: number, bookId = 'legacy', flowReq: Flow = 'classic', opts: RoomOpts = {}): { room: Room; hostKey: string } {
    const book = typeof this.src === 'function' ? this.src(bookId) : this.src;
    const flow: Flow = flowReq === 'show' && book.show?.length ? 'show' : 'classic';
    const hostKey = randomBytes(24).toString('base64url');
    const pin = String(randomInt(100000, 999999));
    const room: Room = {
      code, createdAt: now, hostKeyHash: sha(hostKey), hostPin: pin, hostPinHash: sha(pin),
      phase: 'lobby', joinOpen: true, showPaused: false, frozen: false, sound: true, reduced: false, hideScores: false,
      players: [], nextPlayerNo: 1, seq: 1, flow, plan: flow === 'show' ? Engine.showPlan(book) : DEFAULT_PLAN.slice(), planIdx: 0,
      bookId, tileStatus: Object.fromEntries(book.tiles.filter(t => t.kind === 'tile').map(t => [t.id, 'open' as const])),
      pickOrder: [], pickNo: 0, pickerId: null, round: null, scoreLog: [], scoreSeq: 1, scoreboard: null, lastBoard: {},
      ceremonyStep: 0, tilesPlayed: 0, log: [], processed: {}, processedOrder: [], seed: hashSeed(code + now), neg: true,
      ...(opts.group ? { group: opts.group } : {}), ...(opts.bots ? { test: true } : {}),
    };
    if (flow === 'show') {
      const format = opts.format ?? 'fixed'; room.format = format;
      const isGame = (x: PlanStep) => x.startsWith('tile:') && book.tiles.find(t => t.id === x.slice(5))?.kind !== 'final';
      const games = room.plan.filter(isGame);
      if (format === 'random') { const mix = shuffled(games, () => randomInt(1 << 30) / (1 << 30)); let i = 0; room.plan = room.plan.map(x => (isGame(x) ? mix[i++] : x)); }
      if (format === 'wall') { room.tileStatus = Object.fromEntries(games.map(x => [x.slice(5), 'open' as const])); room.plan = room.plan.map(x => (isGame(x) ? 'wall' : x)); room.pickRule = opts.pickRule ?? 'turns'; }
    }
    if (opts.auto) room.auto = { on: true };
    if (opts.noPractice) room.noPractice = true;
    if (opts.teams) this.setTeams(room, opts.teams);
    for (let i = 0; i < Math.min(MAX_PLAYERS, opts.bots ?? 0); i++) {
      const r = this.join(room, BOT_NAMES[i], { face: (i * 3) % 8, skin: i % 6, hair: (i * 2 + 1) % 9, hairColor: (i * 3) % 8, hat: i % 3 ? 0 : (i + 1) % 6, shirt: i % 5, shirtColor: (i * 3) % 10, acc: 0, bg: i }, now); if (r.ok) r.player.bot = true;
    }
    this.log(room, now, `Raum ${code} erstellt`);
    return { room, hostKey };
  }
  static newCode(exists: (c: string) => boolean): string {
    for (let i = 0; i < 200; i++) { const c = randCode(4); if (!exists(c)) return c; }
    return randCode(5);
  }
  checkHost(room: Room, key: string | undefined): boolean {
    return !!key && sha(key) === room.hostKeyHash;
  }
  /** Gerät, das die Show vorher geführt hat (meist der Laptop): darf die Verwaltungsansicht sehen, aber nicht moderieren. */
  checkDesk(room: Room, key: string | undefined): boolean { return !!key && !!room.deskKeys?.includes(sha(key)); }
  hostLoginPin(room: Room, pin: string): boolean {
    return sha(String(pin).trim()) === room.hostPinHash;
  }
  /** Host-Schlüssel rotieren (PIN-Login auf neuem Gerät). */
  rotateHostKey(room: Room): string {
    room.deskKeys = [room.hostKeyHash, ...(room.deskKeys ?? [])].slice(0, 4);
    const key = randomBytes(24).toString('base64url');
    room.hostKeyHash = sha(key);
    return key;
  }

  // ---------------------------------------------------------------- Spieler
  active(room: Room): PlayerRec[] { return room.players.filter(p => !p.removed); }
  playerByToken(room: Room, token: string | undefined): PlayerRec | null {
    if (!token) return null;
    const h = sha(token);
    return room.players.find(p => !p.removed && p.tokenHash === h) ?? null;
  }
  validAvatar(a: any): a is Avatar {
    if (!a || typeof a !== 'object') return false;
    return (Object.keys(AVATAR_LIMITS) as (keyof typeof AVATAR_LIMITS)[]).every(k => Number.isInteger(a[k]) && a[k] >= 0 && a[k] < AVATAR_LIMITS[k]);
  }
  /** Nur bekannte Merkmale übernehmen; die Akzentfarbe ist je Raum einmalig (bei Bedarf nächste freie Farbe). */
  private seatAvatar(room: Room, a: Avatar, self?: string): Avatar {
    const out = Object.fromEntries((Object.keys(AVATAR_LIMITS) as (keyof typeof AVATAR_LIMITS)[]).map(k => [k, a[k]])) as unknown as Avatar;
    const used = new Set(this.active(room).filter(p => p.id !== self).map(p => p.avatar.bg));
    if (used.has(out.bg)) for (let i = 1; i < AVATAR_LIMITS.bg; i++) { const c = (out.bg + i) % AVATAR_LIMITS.bg; if (!used.has(c)) { out.bg = c; break; } }
    return out;
  }
  setPhoto(room: Room, p: PlayerRec, data: unknown): boolean {
    if (data === null) { delete p.photo; this.bump(room); return true; }
    if (typeof data !== 'string' || data.length > 60_000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) return false;
    p.photo = data; p.photoV = (p.photoV ?? 0) + 1; this.bump(room); return true;
  }
  private avatarOf(room: Room, p: PlayerRec): Avatar { return p.photo ? { ...p.avatar, photo: `/api/photo/${room.code}/${p.id}?v=${p.photoV}` } : p.avatar; }

  // ---------------------------------------------------------------- Teams
  setTeams(room: Room, n: number) {
    if (n < 2) { delete room.teams; for (const p of room.players) delete p.teamId; return; }
    const k = Math.min(4, n); room.teams = Array.from({ length: k }, (_, i) => room.teams?.[i] ?? { id: 't' + (i + 1), name: TEAM_NAMES[i], color: i });
    this.active(room).forEach((p, i) => { p.teamId = room.teams![i % k].id; });
  }
  /** Teamstand: gleich große Teams = Summe; sonst Punkte pro Kopf, damit das kleinere Team keinen Nachteil hat. */
  teamStand(room: Room, score: (pid: string) => number): { id: string; score: number }[] {
    const ts = (room.teams ?? []).map(t => ({ t, m: this.active(room).filter(p => p.teamId === t.id) })).filter(x => x.m.length); const even = new Set(ts.map(x => x.m.length)).size < 2;
    return ts.map(({ t, m }) => { const sum = m.reduce((a, p) => a + score(p.id), 0); return { id: t.id, score: even ? sum : Math.round(sum / m.length) }; }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  }

  cleanName(n: any): string {
    return String(n ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  }
  join(room: Room, name: any, avatar: any, now: number): { ok: true; player: PlayerRec; token: string } | { ok: false; err: string } {
    if (!room.joinOpen || room.phase !== 'lobby') return { ok: false, err: 'lobby_closed' };
    const clean = this.cleanName(name);
    if (clean.length < 1) return { ok: false, err: 'name_required' };
    if (!this.validAvatar(avatar)) return { ok: false, err: 'invalid_avatar' };
    if (this.active(room).length >= MAX_PLAYERS) return { ok: false, err: 'room_full' };
    if (this.active(room).some(p => p.name.toLowerCase() === clean.toLowerCase())) return { ok: false, err: 'name_taken' };
    const token = randomBytes(24).toString('base64url');
    const player: PlayerRec = {
      id: 'p' + room.nextPlayerNo, name: clean, avatar: this.seatAvatar(room, avatar), tokenHash: sha(token),
      recovery: this.uniqueRecovery(room), score: 0, joinedOrder: room.nextPlayerNo, released: false, lastSeen: now,
    };
    if (room.teams) { const size = (id: string) => this.active(room).filter(p => p.teamId === id).length; player.teamId = room.teams.slice().sort((a, b) => size(a.id) - size(b.id))[0].id; }
    room.nextPlayerNo++;
    room.players.push(player);
    this.log(room, now, `${clean} ist beigetreten`);
    this.bump(room);
    return { ok: true, player, token };
  }
  private uniqueRecovery(room: Room): string {
    for (;;) { const c = randCode(6); if (!room.players.some(p => p.recovery === c)) return c; }
  }
  /** Wiederherstellung mit persönlichem Code: rotiert den Token (altes Gerät wird abgemeldet). */
  recover(room: Room, code: string, now: number): { ok: true; player: PlayerRec; token: string } | { ok: false; err: string } {
    const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const p = this.active(room).find(x => x.recovery === c);
    if (!c || !p) return { ok: false, err: 'unknown_code' };
    const token = randomBytes(24).toString('base64url');
    p.tokenHash = sha(token);
    p.released = false;
    this.log(room, now, `${p.name} wurde wiederhergestellt`);
    this.bump(room);
    return { ok: true, player: p, token };
  }
  /** Freigegebenen Platz übernehmen. */
  claim(room: Room, pid: string, now: number): { ok: true; player: PlayerRec; token: string } | { ok: false; err: string } {
    const p = this.active(room).find(x => x.id === pid);
    if (!p || !p.released) return { ok: false, err: 'seat_not_released' };
    const token = randomBytes(24).toString('base64url');
    p.tokenHash = sha(token);
    p.released = false;
    this.log(room, now, `${p.name} hat den Platz auf einem neuen Gerät übernommen`);
    this.bump(room);
    return { ok: true, player: p, token };
  }
  releasedSeats(room: Room) {
    return this.active(room).filter(p => p.released).map(p => ({ id: p.id, name: p.name, avatar: this.avatarOf(room, p) }));
  }

  // ---------------------------------------------------------------- Hilfen
  bump(room: Room) { room.seq++; }
  log(room: Room, now: number, text: string) {
    room.log.push({ at: now, text });
    if (room.log.length > MAX_LOG) room.log.splice(0, room.log.length - MAX_LOG);
  }
  tile(room: Room, id: string): TileDef | undefined { return this.bk(room).tiles.find(t => t.id === id); }
  curTile(room: Room): TileDef | null { return room.round ? this.tile(room, room.round.tileId) ?? null : null; }
  curTask(room: Room): TaskDef | null {
    const t = this.curTile(room);
    return t && room.round ? t.tasks[room.round.taskIndex] ?? null : null;
  }
  private ctx(room: Room, now: number): Ctx | null {
    const round = room.round, task = this.curTask(room);
    if (!round || !task) return null;
    return {
      room, round, task, tile: this.curTile(room) ?? undefined, now, players: this.active(room), scenes: this.bk(room).scenes ?? SCENES, rules: this.bk(room).rules,
      setStage: (stage, seconds) => {
        round.stage = stage; round.stageStartedAt = now; round.stageSeconds = seconds;
        if (seconds == null) { round.deadline = null; round.pausedLeft = null; }
        else if (room.frozen) { round.deadline = null; round.pausedLeft = seconds * 1000; }
        else { round.deadline = now + seconds * 1000; round.pausedLeft = null; }
      },
    };
  }
  scoreKey(room: Room): string { return `${room.round!.tileId}#${room.round!.taskIndex}`; }

  sortedPlayers(room: Room, opts: { throughFinalTask?: number } = {}): { p: PlayerRec; score: number; finalPts: number }[] {
    const finalId = this.bk(room).tiles.find(t => t.kind === 'final')?.id;
    const totals = new Map<string, { score: number; finalPts: number }>();
    for (const p of this.active(room)) totals.set(p.id, { score: 0, finalPts: 0 });
    for (const e of room.scoreLog) {
      const t = totals.get(e.pid); if (!t) continue;
      const isFinal = finalId && e.key.startsWith(finalId + '#');
      if (isFinal && opts.throughFinalTask !== undefined) {
        const idx = Number(e.key.split('#')[1]);
        if (idx >= opts.throughFinalTask) continue;
      }
      t.score += e.applied;
      if (isFinal) t.finalPts += e.applied;
    }
    return this.active(room).map(p => ({ p, ...totals.get(p.id)! }))
      // Gleichstand: 1) mehr Punkte 2) mehr Finalpunkte 3) frühere Anmeldung
      .sort((a, b) => b.score - a.score || b.finalPts - a.finalPts || a.p.joinedOrder - b.p.joinedOrder);
  }
  recompute(room: Room) {
    const bal: Record<string, number> = {};
    for (const e of room.scoreLog) {
      e.applied = room.neg ? e.requested : applyClamped(bal[e.pid] ?? 0, e.requested);
      bal[e.pid] = (bal[e.pid] ?? 0) + e.applied;
    }
    for (const p of room.players) p.score = bal[p.id] ?? 0;
  }
  private addEntry(room: Room, key: string, pid: string, requested: number, label: string, now: number, manual = false) {
    room.scoreLog.push({ id: room.scoreSeq++, key, pid, requested, applied: requested, label, at: now, manual });
  }
  private dropEntries(room: Room, key: string) {
    room.scoreLog = room.scoreLog.filter(e => e.key !== key);
  }

  // ---------------------------------------------------------------- Tick (Timer)
  /** Serverseitige Fristen. Gibt true zurück, wenn sich etwas geändert hat. */
  tick(room: Room, now: number): boolean {
    const a = this.stageTick(room, now), b = this.autoTick(room, now), c = room.test ? botTick(this, room, now) : false;
    return a || b || c;
  }
  hasAnswered(room: Room, pid: string, now: number): boolean { const c = this.ctx(room, now); return !!c && MODES[c.task.mode].answered(c, pid); }
  /** Automatik: Wartezeit bis zum nächsten Schritt; null = hier entscheidet immer der Showmaster. */
  private autoDelay(room: Room): { wait: number; a: Action } | null {
    const r = room.round, done = this.ceremonySteps(room) - 1;
    switch (room.phase) {
      case 'intro': return { wait: 5 + this.active(room).length, a: { k: 'h.introDone' } };
      case 'scoreboard': return { wait: 11, a: { k: 'h.continue' } };
      case 'ceremony': return room.ceremonyStep < done ? { wait: 7, a: { k: 'h.ceremonyNext' } } : null;
      case 'round': if (!r) return null;
        if (r.stage === 'intro') return r.goAt || r.waitUntil || r.card ? null : { wait: r.quick ? 5 : 15, a: { k: 'h.begin' } };
        if (r.stage === 'locked') { const c = this.ctx(room, 0); return c && MODES[c.task.mode].blockReveal?.(c) ? null : { wait: 3, a: { k: 'h.reveal' } }; }
        if (r.stage === 'look') return { wait: 12 + 2 * this.active(room).length, a: { k: 'h.lock' } };
        if (r.stage === 'reveal') return { wait: 14 + (r.m?.show?.every ? r.m.show.every / 1000 * r.m.show.of : 0), a: { k: 'h.next' } };
    }
    return null;
  }
  private autoKey(room: Room) { const r = room.round; return [room.phase, room.planIdx, room.ceremonyStep, r ? `${r.tileId}#${r.taskIndex}#${r.attempt}#${r.stage}` : ''].join('|'); }
  private autoSync(room: Room, now: number) {
    const au = room.auto; if (!au?.on) return;
    if (room.frozen || room.showPaused) { au.key = undefined; au.at = null; return; }
    const key = this.autoKey(room); if (au.key === key) return;
    const d = this.autoDelay(room); au.key = key; au.at = d ? now + d.wait * 1000 : null;
  }
  private autoTick(room: Room, now: number): boolean {
    const au = room.auto; if (!au?.on || room.phase === 'lobby' || room.phase === 'ended') return false;
    this.autoSync(room, now); if (!au.at || now < au.at) return false;
    const d = this.autoDelay(room); au.at = null; if (!d) return false;
    this.remember(room, d.a, now);
    const res = this.hostAction(room, d.a, now); if (!res.ok) { this.undo.get(room)?.pop(); return false; }
    this.autoSync(room, now); this.bump(room); return true;
  }
  // ---------------------------------------------------------------- Rückgängig
  private remember(room: Room, a: Action, now: number) {
    const label = UNDO_LABEL[a.k]; if (!label) return;
    const list = this.undo.get(room) ?? []; this.undo.set(room, list);
    list.push({ label, at: now, frozen: room.frozen, spot: this.spot(room), snap: JSON.stringify(room, (k, v) => (k !== '' && SNAP_SKIP.has(k) ? undefined : v)) });
    if (list.length > UNDO_MAX) list.shift();
  }
  /** Welche Frage bzw. welcher Programmpunkt gerade läuft – „Zurück“ über diese Grenze fragt vorher nach. */
  private spot(room: Room) { const r = room.round; return room.phase === 'round' && r ? `${r.tileId}#${r.taskIndex}` : `${room.phase}|${room.planIdx}`; }
  private undoLast(room: Room, now: number): ActResult {
    const s = this.undo.get(room)?.pop(); if (!s) return { ok: false, err: 'nothing_to_undo' };
    const old = JSON.parse(s.snap); const live = room as any;
    for (const k of Object.keys(live)) if (!SNAP_SKIP.has(k) && !(k in old)) delete live[k];
    Object.assign(live, old);
    const r = room.round, dt = now - s.at;
    if (r) {                                            // Uhr dort fortsetzen, wo sie stand
      r.goAt = null; r.waitUntil = undefined; r.hold = true; delete r.frozenAt;                // nach „Zurück“ entscheidet der Showmaster, wann es weitergeht
      r.stageStartedAt += dt; if (r.deadline !== null) { r.deadline += dt; if (room.frozen) { r.pausedLeft = Math.max(0, r.deadline - now); r.deadline = null; } }
      else if (r.pausedLeft !== null && !room.frozen) { r.deadline = now + r.pausedLeft; r.pausedLeft = null; }
      const b = r.m?.bz; if (b) { b.gen += 1000; b.openAt = now; if (b.answerUntil) b.answerUntil += dt; if (b.decideAt) b.decideAt += dt; }
    }
    this.recompute(room);
    if (room.auto) { room.auto.key = this.autoKey(room); room.auto.at = null; }      // nach „Rückgängig“ wartet die Automatik auf den Showmaster
    this.log(room, now, `Rückgängig: ${s.label}`);
    return { ok: true, info: { label: s.label } };
  }
  private stageTick(room: Room, now: number): boolean {
    const c = this.ctx(room, now);
    if (!c || room.phase !== 'round') return false;
    if (!room.frozen && !room.showPaused) {
      const q = c.round;
      if (q.stage === 'intro' && (q.waitUntil ? now >= q.waitUntil || !this.waiting(room, c).length : q.goAt && now >= q.goAt)) {
        if (!q.waitUntil && this.waiting(room, c).length) { q.waitUntil = now + MAP_WAIT; this.bump(room); return true; }
        this.beginTask(room, c, now); this.bump(room); return true;
      }
      const sh = q.stage === 'reveal' ? q.m?.show : null;
      if (sh?.next && now >= sh.next) { sh.n++; sh.next = sh.n < sh.of ? now + sh.every : null; this.bump(room); return true; }
      // Alle haben abgegeben oder die Zeit ist um: von selbst auflösen – außer der Showmaster muss noch etwas entscheiden
      if ((q.stage === 'locked' || q.stage === 'review') && !q.hold && !MODES[c.task.mode].confirm && now - q.stageStartedAt >= AUTO_REVEAL && !MODES[c.task.mode].blockReveal?.(c)) {
        this.remember(room, { k: 'h.reveal' }, now); const res = this.doReveal(room, c, now);
        if (res.ok) { this.autoSync(room, now); this.bump(room); return true; } this.undo.get(room)?.pop(); q.hold = true;
      }
    }
    if (!room.frozen && buzzTick(c)) { this.bump(room); return true; }
    const r = c.round;
    let changed = false;
    for (let guard = 0; guard < 8; guard++) {
      if ((r.stage === 'view' || r.stage === 'open' || r.stage === 'bet') && r.deadline !== null && now >= r.deadline && r.pausedLeft === null) {
        // Folge-Stage startet ab dem eigentlichen Fristende (keine Drift)
        const at = r.deadline;
        const c2 = { ...c, now: at, setStage: (s: any, sec: any) => { c.setStage(s, sec); if (sec != null && !room.frozen) { r.stageStartedAt = at; r.deadline = at + sec * 1000; } } };
        MODES[c.task.mode].advance(c2 as Ctx);
        changed = true;
      } else break;
    }
    if (changed) this.bump(room);
    return changed;
  }
  /** Handys, die bei einer Kartenfrage noch laden (nur verbundene echte Spieler). */
  private waiting(room: Room, c: Ctx): string[] { return c.task.mode !== 'geo' ? [] : c.players.filter(p => !p.bot && this.liveSet.has(room.code + ':' + p.id) && !c.round.ready?.[p.id]).map(p => p.id); }
  private beginTask(room: Room, c: Ctx, now: number) { const r = c.round; r.goAt = null; r.waitUntil = undefined; room.rulesOpen = false; MODES[c.task.mode].begin(c); this.log(room, now, `Aufgabe ${r.taskIndex + 1} gestartet`); }
  private afterSubmit(room: Room, c: Ctx) {
    const mode = MODES[c.task.mode];
    for (let i = 0; i < 6 && mode.complete?.(c); i++) mode.advance(c);
  }

  // ---------------------------------------------------------------- Aktionen
  act(room: Room, actor: Actor, reqId: string, a: Action, now: number): ActResult {
    if (reqId && room.processed[reqId]) return { ...room.processed[reqId], dup: true };
    const undoable = actor.role === 'host' && !!UNDO_LABEL[a.k];
    if (undoable) this.remember(room, a, now);
    const res = this.dispatch(room, actor, a, now);
    if (undoable && (!res.ok || res.dup)) this.undo.get(room)?.pop();
    if (res.ok) { this.autoSync(room, now); this.bump(room); }
    if (reqId) {
      room.processed[reqId] = res;
      room.processedOrder.push(reqId);
      while (room.processedOrder.length > MAX_PROCESSED) delete room.processed[room.processedOrder.shift()!];
    }
    return res;
  }

  private dispatch(room: Room, actor: Actor, a: Action, now: number): ActResult {
    if (actor.role === 'tv') return { ok: false, err: 'forbidden' };
    if (actor.role === 'player') return this.playerAction(room, actor.pid!, a, now);
    if (!a.k.startsWith('h.')) return { ok: false, err: 'forbidden' };
    return this.hostAction(room, a, now);
  }

  rid(r: RoundState) { return `${r.tileId}#${r.taskIndex}#${r.attempt}`; }
  /** Eingaben gelten nur für die Frage und Phase, die beim Absenden auf dem Handy zu sehen war. */
  private stale(c: Ctx, a: { rid?: string; st?: string }): ActResult | null {
    if (a.rid !== undefined && a.rid !== this.rid(c.round)) return { ok: false, err: 'stale' };
    return a.st !== undefined && a.st !== c.round.stage ? { ok: false, err: 'closed' } : null;
  }
  private playerAction(room: Room, pid: string, a: Action, now: number): ActResult {
    const p = this.active(room).find(x => x.id === pid);
    if (!p) return { ok: false, err: 'unknown_player' };
    switch (a.k) {
      case 'submit': {
        if (room.phase !== 'round' || !room.round) return { ok: false, err: 'no_round' };
        if (room.showPaused) return { ok: false, err: 'paused' };
        const c = this.ctx(room, now)!, old = this.stale(c, a); if (old) return old;
        const r = MODES[c.task.mode].submit(c, pid, a.payload);
        if (r.ok && !r.dup) { this.afterSubmit(room, c); }
        return r;
      }
      case 'hint': {
        const c = this.ctx(room, now);
        if (!c || room.phase !== 'round') return { ok: false, err: 'no_round' };
        const old = this.stale(c, a); if (old) return old;
        const m = MODES[c.task.mode];
        return m.hint ? m.hint(c, pid) : { ok: false, err: 'unsupported' };
      }
      case 'ready': {
        const c = this.ctx(room, now); if (!c || room.phase !== 'round' || a.rid !== this.rid(c.round)) return { ok: false, err: 'stale' };
        if (c.round.ready?.[pid]) return { ok: true, dup: true };
        (c.round.ready ??= {})[pid] = true; return { ok: true };
      }
      case 'pick': {
        if (room.phase !== 'wall' || room.pickerId !== pid) return { ok: false, err: 'not_your_turn' };
        return this.pickTile(room, a.tileId, now);
      }
      case 'setAvatar': {
        if (room.phase !== 'lobby') return { ok: false, err: 'locked' };
        if (a.name !== undefined) {
          const n = this.cleanName(a.name);
          if (!n) return { ok: false, err: 'name_required' };
          if (this.active(room).some(x => x.id !== pid && x.name.toLowerCase() === n.toLowerCase())) return { ok: false, err: 'name_taken' };
          p.name = n;
        }
        if (a.avatar !== undefined) { if (!this.validAvatar(a.avatar)) return { ok: false, err: 'invalid_avatar' }; p.avatar = this.seatAvatar(room, a.avatar, p.id); }
        return { ok: true };
      }
      default: return { ok: false, err: 'forbidden' };
    }
  }

  // ---------------------------------------------------------------- Ablaufsteuerung
  /** Kacheln, die wegen der Verteilungsregeln (Fußball-/Modus-Limit) gerade nicht wählbar sind. Nie alle auf einmal. */
  blockedTiles(room: Room): Set<string> {
    const rules = this.bk(room).rules;
    const out = new Set<string>();
    if (room.format === 'wall') return out;
    if (!rules || (rules.maxFootball === undefined && rules.maxPerMode === undefined)) return out;
    const tiles = this.bk(room).tiles.filter(t => t.kind === 'tile');
    const chosen = tiles.filter(t => room.tileStatus[t.id] === 'selected' || room.tileStatus[t.id] === 'played');
    const f = chosen.filter(t => t.football).length;
    const open = tiles.filter(t => room.tileStatus[t.id] === 'open');
    for (const t of open) {
      const m = chosen.filter(c => c.mode === t.mode).length;
      if ((t.football && rules.maxFootball !== undefined && f >= rules.maxFootball) || (rules.maxPerMode !== undefined && m >= rules.maxPerMode)) out.add(t.id);
    }
    if (open.length && open.every(t => out.has(t.id))) out.clear();
    return out;
  }
  private pickTile(room: Room, tileId: string, now: number): ActResult {
    if (room.phase !== 'wall') return { ok: false, err: 'wrong_phase' };
    const t = this.tile(room, tileId);
    if (!t || !(tileId in room.tileStatus)) return { ok: false, err: 'unknown_tile' };
    if (room.tileStatus[tileId] !== 'open') return { ok: false, err: 'tile_used' };
    if (this.blockedTiles(room).has(tileId)) return { ok: false, err: 'tile_limited' };
    room.tileStatus[tileId] = 'selected';
    this.startRound(room, t, now);
    const picker = room.players.find(p => p.id === room.pickerId);
    this.log(room, now, `${picker?.name ?? 'Host'} wählt „${t.title}“`);
    return { ok: true };
  }
  private startRound(room: Room, t: TileDef, now: number) {
    room.phase = 'round'; room.rulesOpen = false; room.tileStartedAt = now;
    room.round = this.freshRound(t.id, Math.max(0, this.nextTask(room, t, 0)), now);
    room.scoreboard = null; if (t.kind === 'final' && this.bk(room).rules?.finalCard) room.round.card = true;
  }
  /** Nächste zu spielende Aufgabe ab Index i (−1 = Runde zu Ende); überspringt Proberunden, wenn der Abend ohne Proben läuft. */
  private nextTask(room: Room, t: TileDef, i: number): number { while (i < t.tasks.length && room.noPractice && t.tasks[i].practice) i++; return i < t.tasks.length ? i : -1; }
  private freshRound(tileId: string, taskIndex: number, now: number, attempt = 0): RoundState {
    return { tileId, taskIndex, stage: 'intro', stageStartedAt: now, deadline: null, pausedLeft: null, stageSeconds: null, m: {}, pm: {}, result: null, attempt };
  }
  /** Folgefrage im selben Spiel: keine Regelkarte mehr, startet nach kurzer Ankündigung von selbst. Rollen (Duell, Entschärfer, Hochstapler) wählt weiter der Showmaster. */
  private followUp(room: Room, taskIndex: number, now: number, attempt = 0) {
    const old = room.round!, keep = old.m?.buzzerSet, fix = attempt ? old.m?.buzzerNow : undefined;
    room.rulesOpen = false; room.round = this.freshRound(old.tileId, taskIndex, now, attempt); const r = room.round; r.quick = true;
    if (keep) r.m = { buzzerSet: keep, ...(fix ? { buzzerNow: true } : {}) };                       // Buzzer-Wahl gilt für die ganze Runde
    const c = this.ctx(room, now)!; r.goAt = MODES[c.task.mode].propose ? null : now + QUICK_START;
  }
  private enterPlan(room: Room, now: number) {
    room.pickerId = null;
    room.round = null;
    const step = room.plan[room.planIdx];
    if (!step) { room.phase = 'ceremony'; room.ceremonyStep = 0; room.hideScores = false; return; }
    if (step.startsWith('tile:')) {                       // feste Show: Runde direkt starten (Regelkarte, Host gibt die Aufgabe frei)
      const t = this.tile(room, step.slice(5));
      if (!t) { this.log(room, now, `Runde „${step.slice(5)}“ fehlt im Paket – übersprungen`); this.nextPlan(room, now); return; }
      if (t.kind === 'final') room.hideScores = true;
      this.startRound(room, t, now);
      return;
    }
    switch (step) {
      case 'wall': {
        room.phase = 'wall';
        const ids = this.active(room).map(p => p.id);
        // Auswahlreihenfolge: Spieler reihum
        if (!room.pickOrder.length) room.pickOrder = shuffled(ids, rng(room.seed));
        let guard = 0;
        do { room.pickerId = room.pickOrder[room.pickNo % room.pickOrder.length]; room.pickNo++; guard++; }
        while (guard <= room.pickOrder.length && !ids.includes(room.pickerId!));
        if (room.format === 'wall' && room.tilesPlayed > 0) {
          if (room.pickRule === 'last') room.pickerId = this.sortedPlayers(room).at(-1)?.p.id ?? room.pickerId;
          if (room.pickRule === 'winner') { const w = Object.values(room.tileWinner ?? {}).at(-1); if (w && ids.includes(w)) room.pickerId = w; }
        }
        break;
      }
      case 'surprise': {
        const t = this.bk(room).tiles.find(x => x.kind === 'surprise')!;
        this.startRound(room, t, now);
        break;
      }
      case 'final': {
        const t = this.bk(room).tiles.find(x => x.kind === 'final')!;
        room.hideScores = true;
        this.startRound(room, t, now);
        break;
      }
      case 'board': {
        const prev = { ...room.lastBoard };
        room.phase = 'scoreboard';
        const nPlayed = room.tilesPlayed;
        const finalNext = this.stepKind(room, room.planIdx + 1) === 'final';
        const afterSurprise = this.stepKind(room, room.planIdx - 1) === 'surprise';
        room.scoreboard = {
          title: finalNext ? (this.boardName(room) === 'Zwischenstand' ? 'Letzter sichtbarer Stand' : `Letztes ${this.boardName(room)}`) : this.boardName(room),
          reason: finalNext ? 'Im Finale wird die Rangliste verborgen – alles ist noch möglich!' : `Nach ${nPlayed} gespielten ${room.flow === 'show' ? 'Runden' : 'Kategorien'}${afterSurprise ? ' und der Überraschungsrunde' : ''}`,
          prev, ...(room.boards ? {} : { first: true }),
        };
        room.boards = (room.boards ?? 0) + 1;
        room.lastBoard = Object.fromEntries(this.active(room).map(p => [p.id, p.score]));
        break;
      }
    }
  }
  /** Art eines Planschritts: 'round' | 'surprise' | 'final' | 'board' | 'wall' | undefined */
  stepKind(room: Room, idx: number): 'round' | 'surprise' | 'final' | 'board' | 'wall' | undefined {
    const s = room.plan[idx];
    if (!s) return undefined;
    if (s === 'board' || s === 'wall' || s === 'surprise' || s === 'final') return s === 'wall' ? 'wall' : s;
    const t = this.tile(room, s.slice(5));
    return t?.kind === 'surprise' ? 'surprise' : t?.kind === 'final' ? 'final' : 'round';
  }
  private nextPlan(room: Room, now: number) {
    room.planIdx++;
    this.enterPlan(room, now);
  }
  private finishTile(room: Room, now: number) {
    const t = this.curTile(room)!;
    if (t.id in room.tileStatus) room.tileStatus[t.id] = 'played';
    const sum = (pid: string) => room.scoreLog.reduce((a, e) => a + (e.pid === pid && e.key.startsWith(t.id + '#') ? e.applied : 0), 0);
    const best = this.active(room).map(p => ({ id: p.id, s: sum(p.id) })).sort((a, b) => b.s - a.s);
    if (best[0]?.s > 0 && best[0].s !== best[1]?.s) (room.tileWinner ??= {})[t.id] = best[0].id;
    room.tilesPlayed++;
    this.log(room, now, `„${t.title}“ beendet`);
    this.nextPlan(room, now);
  }
  private freeze(room: Room, now: number) {
    const r = room.round; if (r && !room.frozen) r.frozenAt = now;
    room.frozen = true;
    if (r && r.deadline !== null) { r.pausedLeft = Math.max(0, r.deadline - now); r.deadline = null; }
  }
  private unfreeze(room: Room, now: number) {
    room.frozen = false;
    const r = room.round;
    if (r?.frozenAt) { const d = now - r.frozenAt; r.stageStartedAt += d; if (r.goAt) r.goAt += d; delete r.frozenAt; }          // Pausen zählen nicht als Antwortzeit
    if (r && r.pausedLeft !== null) { r.deadline = now + r.pausedLeft; r.pausedLeft = null; }
  }
  private forceLock(c: Ctx) {
    const mode = MODES[c.task.mode];
    for (let i = 0; i < 12 && (['view', 'open', 'bet'] as string[]).includes(c.round.stage); i++) mode.advance(c);
  }
  private doReveal(room: Room, c: Ctx, now: number): ActResult {
    const r = c.round;
    if (r.stage === 'reveal') return { ok: true, dup: true };
    if (r.stage === 'intro') return { ok: false, err: 'not_started' };
    this.forceLock(c);
    if (MODES[c.task.mode].blockReveal?.(c)) return { ok: false, err: 'review_needed' };
    const res = MODES[c.task.mode].score(c);
    delete res.reveal.explain;                                                    // Zusatztexte bleiben gespeichert, kommen aber nicht in die Show
    res.reveal = { ...res.reveal, missing: c.players.filter(p => !MODES[c.task.mode].answered(c, p.id)).map(p => p.id) };   // wer nichts abgegeben hat (für die TV-Auflösung)
    if (c.task.practice) {
      // Proberunde: Auflösung wie gewohnt, aber niemals Punkte buchen (gezeigte Punkte = „so wäre es gewertet worden“)
      r.result = { entries: [], reveal: { ...res.reveal, practice: true }, shown: res.entries };
    } else {
      r.result = res;
      const key = this.scoreKey(room);
      this.dropEntries(room, key);
      for (const e of res.entries) this.addEntry(room, key, e.pid, e.delta, e.label, now);
      this.recompute(room);
    }
    if (c.task.image && c.task.mode !== 'link') r.result.reveal.solimg = mediaToken(room, r);
    const st = MODES[c.task.mode].steps?.(c, r.result.reveal); if (st?.of) (r.m ??= {}).show = { ...st, next: st.every && st.n < st.of ? now + 1500 : null };
    c.setStage('reveal', null);
    if (!room.test) this.onPlayed?.(room, this.curTile(room)!, r.taskIndex, now);
    this.log(room, now, `Auflösung: ${this.curTile(room)!.title} · Aufgabe ${r.taskIndex + 1}`);
    return { ok: true };
  }

  private hostAction(room: Room, a: Action, now: number): ActResult {
    const ok: ActResult = { ok: true };
    const bad = (e: string): ActResult => ({ ok: false, err: e });
    switch (a.k) {
      case 'h.joinOpen': if (room.phase !== 'lobby') return bad('wrong_phase'); room.joinOpen = !!a.open; return ok;
      case 'h.startShow': {
        if (room.phase !== 'lobby') return { ok: true, dup: true };
        if (this.active(room).length < 1) return bad('no_players');
        room.joinOpen = false; room.phase = 'intro';
        // Identisches Startguthaben für alle (Einsätze gibt es nur aus vorhandenen Punkten)
        const credit = this.bk(room).rules?.startCredit ?? 0;
        if (credit > 0 && !room.scoreLog.some(e => e.key === 'start')) {
          for (const p of this.active(room)) this.addEntry(room, 'start', p.id, credit, 'Startguthaben', now);
          this.recompute(room);
          room.lastBoard = Object.fromEntries(this.active(room).map(p => [p.id, p.score]));
        }
        room.pickOrder = shuffled(this.active(room).map(p => p.id), rng(room.seed));
        this.log(room, now, 'Show gestartet');
        return ok;
      }
      case 'h.introDone': {
        if (room.phase !== 'intro') return { ok: true, dup: true };
        room.planIdx = 0; this.enterPlan(room, now); return ok;
      }
      case 'h.pick': return this.pickTile(room, a.tileId, now);
      case 'h.setPicker': {
        if (room.phase !== 'wall' || !this.active(room).some(p => p.id === a.pid)) return bad('wrong_phase');
        room.pickerId = a.pid; return ok;
      }
      case 'h.sound': room.sound = !!a.on; return ok;
      case 'h.liveRank': room.liveRank = !!a.on; return ok;
      case 'h.soundTest': room.soundTest = (room.soundTest ?? 0) + 1; return ok;
      case 'h.music': { const cur = room.music ?? { on: false, vol: 25 }; room.music = { on: a.on ?? cur.on, vol: Math.max(0, Math.min(100, Math.round(a.vol ?? cur.vol))) }; return ok; }
      case 'h.reduced': room.reduced = !!a.on; return ok;
      case 'h.showPause': {
        room.showPaused = !!a.paused;
        if (a.paused) this.freeze(room, now); else this.unfreeze(room, now);
        return ok;
      }
      case 'h.pause': {
        if (!a.paused && room.showPaused) return bad('paused');          // Während der Show-Pause läuft kein Timer weiter
        if (a.paused) this.freeze(room, now); else this.unfreeze(room, now);
        return ok;
      }
      case 'h.scoreboard': {
        if (a.show && room.phase === 'wall') {
          room.scoreboard = { title: this.boardName(room), reason: 'Zwischendurch eingeblendet', prev: { ...room.lastBoard }, manual: true, ...(room.boards ? {} : { first: true }) }; room.boards = (room.boards ?? 0) + 1;
          room.lastBoard = Object.fromEntries(this.active(room).map(p => [p.id, p.score]));
          room.phase = 'scoreboard';
          return ok;
        }
        return bad('wrong_phase');
      }
      case 'h.continue': {
        if (room.phase === 'scoreboard') {
          if (room.scoreboard?.manual) { room.phase = 'wall'; room.scoreboard = null; return ok; }
          this.nextPlan(room, now);
          return ok;
        }
        return { ok: true, dup: true };
      }
      case 'h.adjust': {
        const p = this.active(room).find(x => x.id === a.pid);
        const d = Math.trunc(Number(a.delta));
        if (!p || !Number.isFinite(d) || d === 0 || Math.abs(d) > 5000) return bad('invalid');
        this.addEntry(room, 'manual', p.id, d, `Host-Korrektur: ${String(a.note ?? '').slice(0, 60) || 'ohne Notiz'}`, now, true);
        this.recompute(room);
        this.log(room, now, `Punktekorrektur ${p.name}: ${d > 0 ? '+' : ''}${d}`);
        return ok;
      }
      case 'h.undo': return this.undoLast(room, now);
      case 'h.auto': room.auto = { on: !!a.on }; return ok;
      case 'h.hold': if (room.auto) { room.auto.key = this.autoKey(room); room.auto.at = null; } return ok;
      case 'h.teams': { if (room.phase !== 'lobby' && room.phase !== 'intro') return bad('only_in_lobby'); this.setTeams(room, Math.trunc(Number(a.n)) || 0); return ok; }
      case 'h.setTeam': { const p = this.active(room).find(x => x.id === a.pid); if (!p || !room.teams?.some(t => t.id === a.teamId)) return bad('invalid'); p.teamId = a.teamId; return ok; }
      case 'h.teamName': { const t = room.teams?.find(x => x.id === a.teamId), n = this.cleanName(a.name); if (!t || !n) return bad('invalid'); t.name = n; return ok; }
      case 'h.pickRule': { if (room.format !== 'wall' || !['turns', 'last', 'winner'].includes(a.rule)) return bad('invalid'); room.pickRule = a.rule; return ok; }
      case 'h.release': {
        const p = this.active(room).find(x => x.id === a.pid);
        if (!p) return bad('unknown_player');
        p.released = true; p.tokenHash = sha(randomBytes(16).toString('hex'));
        this.log(room, now, `Platz von ${p.name} freigegeben`);
        return ok;
      }
      case 'h.remove': {
        const p = this.active(room).find(x => x.id === a.pid);
        if (!p) return bad('unknown_player');
        if (room.phase !== 'lobby') return bad('only_in_lobby');
        p.removed = true; return ok;
      }
      case 'h.end': room.phase = 'ended'; this.log(room, now, 'Show beendet'); return ok;
      case 'h.ceremonyNext': {
        if (room.phase !== 'ceremony') return bad('wrong_phase');
        const max = this.ceremonySteps(room) - 1;
        if (room.ceremonyStep < max) room.ceremonyStep++;
        return ok;
      }
      case 'h.startFinal': return bad('use_begin');
      case 'h.backToWall': {
        if (room.flow === 'show' && room.format !== 'wall') return bad('not_allowed');        // feste Show kennt keine Wand
        if (room.phase !== 'round' || !room.round) return bad('wrong_phase');
        const t = this.curTile(room)!;
        if (!(t.id in room.tileStatus)) return bad('not_allowed');
        // Kachel wieder freigeben, Punkte dieser Kachel verwerfen, Auswahl bleibt beim selben Spieler
        room.tileStatus[t.id] = 'open';
        for (let i = 0; i < t.tasks.length; i++) this.dropEntries(room, `${t.id}#${i}`);
        this.recompute(room);
        room.round = null; room.phase = 'wall';
        return ok;
      }
    }
    // --- Runden-Aktionen ---
    const c = this.ctx(room, now);
    if (!c || room.phase !== 'round') return bad('no_round');
    const mode = MODES[c.task.mode];
    const r = c.round;
    switch (a.k) {
      case 'h.assign': {
        if (r.stage !== 'intro') return bad('wrong_phase');
        const need = mode.propose?.(c)?.need; if (!need) return bad('not_allowed');
        const pids = [...new Set((a.pids ?? []).map(String))];
        if (pids.length !== Math.min(need, c.players.length) || !pids.every(id => c.players.some(p => p.id === id))) return bad('invalid');
        r.m = { ...(r.m ?? {}), assigned: pids }; return ok;
      }
      case 'h.begin': {
        if (r.stage !== 'intro' || (a.card && !r.card)) return { ok: true, dup: true };
        if (r.card) { delete r.card; return ok; }                        // Finalbildschirm → Spielerklärung; die Frage startet erst mit dem nächsten Druck
        if (!r.waitUntil && this.waiting(room, c).length) { r.waitUntil = now + MAP_WAIT; return ok; }        // Karten laden noch; ein zweiter Druck startet trotzdem
        this.beginTask(room, c, now); return ok;
      }
      case 'h.lock': {
        if (!(['view', 'open', 'look', 'bet'] as string[]).includes(r.stage)) return { ok: true, dup: true };
        if (c.task.mode === 'link') this.forceLock(c); else mode.advance(c);
        this.afterSubmit(room, c); return ok;
      }
      case 'h.turn': return ['skip', 'ok', 'no'].includes(a.op) && lineupHost(c, a.op) ? ok : bad('wrong_phase');
      case 'h.rules': {
        if (r.stage === 'intro' && !r.quick) return { ok: true, dup: true };
        const on = !!a.show; if (on === !!room.rulesOpen) return { ok: true, dup: true }; room.rulesOpen = on;
        if (on) this.freeze(room, now); else if (!room.showPaused) this.unfreeze(room, now);
        return ok;
      }
      case 'h.reveal': return this.doReveal(room, c, now);
      case 'h.judge': {
        const res = judge(c, !!a.ok); if (!res) return bad('nobody_active');
        return res === 'reveal' ? this.doReveal(room, c, now) : ok;
      }
      case 'h.buzz': return buzzHost(c, a.op, a.pid) ? ok : bad('no_buzzer');
      case 'h.buzzer': {
        if (r.stage !== 'intro' || !BUZZER_MODES.includes(c.task.mode)) return bad('wrong_phase');
        const o = normalizeBuzzer(a.opts); if (!o) return bad('invalid');
        r.m = { ...(r.m ?? {}), buzzerSet: o, buzzerNow: true }; r.goAt = null; return ok;       // wer noch etwas einstellt, startet auch selbst
      }
      case 'h.mark': {
        if (r.stage !== 'reveal' || !r.result) return bad('not_revealed');
        if (c.task.practice) return bad('practice');
        const pts = Math.trunc(Number(a.points)); if (!c.players.some(p => p.id === a.pid) || !Number.isFinite(pts) || Math.abs(pts) > 2000) return bad('invalid');
        const key = this.scoreKey(room);
        room.scoreLog = room.scoreLog.filter(e => !(e.key === key && e.pid === a.pid));
        if (pts !== 0) this.addEntry(room, key, a.pid, pts, 'Vom Showmaster korrigiert', now, true);
        this.recompute(room);
        for (const row of [...(r.result.reveal?.rows ?? []), ...(r.result.reveal?.guesses ?? [])]) if (row.pid === a.pid) { row.points = pts; if ('correct' in row && typeof row.correct === 'boolean') row.correct = pts > 0; row.marked = true; }
        this.log(room, now, `Bewertung ${c.players.find(p => p.id === a.pid)!.name}: ${pts} Punkte`);
        return ok;
      }
      case 'h.skipPractice': {
        if (!c.task.practice) return bad('not_allowed');
        const tile = this.curTile(room)!; let i = r.taskIndex; while (i < tile.tasks.length && tile.tasks[i].practice) i++;
        if (i < tile.tasks.length) this.followUp(room, i, now); else this.finishTile(room, now);
        return ok;
      }
      case 'h.more': {                                                   // zeigt nur mehr, die Wertung steht schon fest
        const sh = r.stage === 'reveal' ? r.m?.show : null; if (!sh) return bad('not_revealed');
        if (sh.n >= sh.of || Number(a.n) !== sh.n && !a.all) return { ok: true, dup: true };
        sh.n = a.all ? sh.of : sh.n + 1; sh.next = sh.every && sh.n < sh.of ? now + sh.every : null; return ok;
      }
      case 'h.next': {
        if (r.stage !== 'reveal') return bad('not_revealed');
        const tile = this.curTile(room)!;
        const nt = this.nextTask(room, tile, r.taskIndex + 1);
        if (nt >= 0) {
          this.followUp(room, nt, now); return ok;
        }
        this.finishTile(room, now); return ok;
      }
      case 'h.addTime': {
        const s = Math.max(1, Math.min(300, Math.trunc(Number(a.seconds) || 0)));
        if (r.deadline !== null) r.deadline += s * 1000;
        else if (r.pausedLeft !== null) r.pausedLeft += s * 1000;
        else if (r.stage === 'locked' && c.task.mode !== 'rank') c.setStage('open', s);
        else return bad('no_timer');
        return ok;
      }
      case 'h.restartTask': {
        this.dropEntries(room, this.scoreKey(room)); this.recompute(room);
        this.followUp(room, r.taskIndex, now, r.attempt + 1);
        this.log(room, now, `Aufgabe ${r.taskIndex + 1} wurde neu gestartet`);
        return ok;
      }
      case 'h.skipTask': {
        this.dropEntries(room, this.scoreKey(room)); this.recompute(room);
        const tile = this.curTile(room)!;
        const nt = this.nextTask(room, tile, r.taskIndex + 1);
        if (nt >= 0) this.followUp(room, nt, now);
        else this.finishTile(room, now);
        return ok;
      }
      case 'h.skipTile': this.finishTile(room, now); return ok;
      case 'h.review': {
        if ((c.task.mode !== 'unique' && c.task.mode !== 'link') || (r.stage !== 'review' && r.stage !== 'locked')) return bad('wrong_phase');
        r.hold = true;                                   // hat der Showmaster geprüft, löst er auch selbst auf
        r.m.overrides ??= {};
        const dec = a.decision as any; const key = String(a.groupKey ?? '').slice(0, 120);
        const okDec = dec === 'valid' || dec === 'invalid' || dec === 'auto' || (dec === 'split' && key.startsWith('a:')) || (dec && typeof dec === 'object' && (typeof dec.mapTo === 'string' || typeof dec.sameAs === 'string'));
        if (!key || !okDec) return bad('invalid');
        if (dec === 'split') for (const [k, v] of Object.entries<any>(r.m.overrides)) if (v?.sameAs === key.slice(2)) delete r.m.overrides[k];       // wer ihr zugeordnet war, zählt wieder für sich
        if (dec === 'auto') delete r.m.overrides[key]; else r.m.overrides[key] = dec;     // „auto“ stellt die automatische Entscheidung wieder her
        return ok;
      }
    }
    return bad('unknown_action');
  }

  ceremonySteps(room: Room): number {
    const k = this.bk(room).tiles.find(t => t.kind === 'final')?.tasks.length ?? 0;
    return 1 + k + 4; // Stand davor, je Finalaufgabe, Platz n..4, 3, 2, 1
  }

  // ---------------------------------------------------------------- Sichten
  buildView(room: Room, aud: Audience, now: number): View {
    const active = this.active(room);
    const sorted = this.sortedPlayers(room);
    const rankOf = new Map<string, number>();
    sorted.forEach((s, i) => rankOf.set(s.p.id, i > 0 && s.score === sorted[i - 1].score ? rankOf.get(sorted[i - 1].p.id)! : i + 1));
    const ceremonyHide = room.phase === 'ceremony' && room.ceremonyStep < this.ceremonySteps(room) - 1;
    const hide = (room.hideScores || ceremonyHide) && aud.role !== 'host';
    const c = this.ctx(room, now);
    const answeredFor = (pid: string): boolean => {
      if (!c || room.phase !== 'round' || c.round.stage === 'intro' || c.round.stage === 'reveal') return false;
      return MODES[c.task.mode].answered(c, pid);
    };
    const players: PlayerPublic[] = active.map(p => ({
      id: p.id, name: p.name, avatar: this.avatarOf(room, p), ...(p.teamId && room.teams ? { teamId: p.teamId } : {}),
      score: hide ? null : p.score, rank: hide ? null : rankOf.get(p.id) ?? null,
      connected: !!p.bot || this.liveSet.has(room.code + ':' + p.id), ...(p.bot ? { bot: true } : {}),
      answered: answeredFor(p.id), seatReleased: p.released, joinedOrder: p.joinedOrder,
    }));
    const view: View = {
      v: 1, seq: room.seq, now,
      room: {
        code: room.code, phase: room.phase, joinOpen: room.joinOpen, showPaused: room.showPaused, sound: room.sound,
        reduced: room.reduced, hideScores: hide,
        act: this.actLabel(room),
        progress: { tilesPlayed: room.tilesPlayed, tilesTotal: room.flow === 'show' ? room.plan.filter(x => x !== 'board').length : room.plan.filter(s => s === 'wall').length + 2 },
        flow: room.flow ?? 'classic', boardName: this.boardName(room),
        brand: { title: this.bk(room).rules?.showTitle || BRAND_NAME, winner: this.bk(room).rules?.winnerTitle || BRAND_NAME + '-Champion', tagline: this.bk(room).rules?.tagline || undefined, winnerLine: this.bk(room).rules?.winnerLine || undefined },
        liveRank: room.liveRank ?? true, music: room.music ?? { on: false, vol: 25 }, soundTest: room.soundTest ?? 0,
        ...(room.flow === 'show' ? { agenda: this.agenda(room, aud) } : {}),
        format: room.format ?? 'fixed', auto: { on: !!room.auto?.on, at: room.auto?.on ? room.auto.at ?? null : null },
        ...(room.teams ? { teams: this.teamViews(room, hide) } : {}), ...(room.test ? { test: true } : {}),
      },
      players, wall: null, round: null, scoreboard: null, ceremony: null,
    };
    if (room.phase === 'wall') {
      const picker = aud.role === 'player' && aud.pid === room.pickerId;
      const blocked = this.blockedTiles(room);
      view.wall = {
        tiles: this.bk(room).tiles.filter(t => t.id in room.tileStatus).map<TileView>(t => ({
          id: t.id, title: t.title, topic: t.topic, icon: t.icon, color: t.color, kind: t.kind, status: room.tileStatus[t.id] ?? 'open', ...(blocked.has(t.id) ? { blocked: true } : {}),
          ...(room.tileStatus[t.id] === 'played' || room.format === 'wall' ? { mode: t.tasks[0].mode } : {}), ...(room.tileWinner?.[t.id] ? { winner: room.tileWinner[t.id] } : {}),
        })),
        pickerId: room.pickerId, pickNo: room.pickNo, pickerMayPick: !!picker,
      };
      if (aud.role === 'player') view.isPicker = picker;
    }
    if (room.phase === 'round' && c) view.round = this.roundView(room, c, aud);
    if (room.phase === 'scoreboard' && room.scoreboard) {
      view.scoreboard = {
        title: room.scoreboard.title, reason: room.scoreboard.reason,
        standings: sorted.map(s => ({ id: s.p.id, score: s.score, prev: room.scoreboard!.prev[s.p.id] ?? 0, ...(room.scoreboard!.first ? {} : { was: 1 + sorted.filter(x => (room.scoreboard!.prev[x.p.id] ?? 0) > (room.scoreboard!.prev[s.p.id] ?? 0)).length, place: rankOf.get(s.p.id) }) })),
        ...(room.teams ? { teams: (() => { const pv = new Map(this.teamStand(room, id => room.scoreboard!.prev[id] ?? 0).map(t => [t.id, t.score])); return this.teamStand(room, id => sorted.find(s => s.p.id === id)!.score).map(t => ({ ...t, prev: pv.get(t.id) ?? 0 })); })() } : {}),
      };
    }
    if (room.phase === 'ceremony' || room.phase === 'ended') {
      const steps = this.ceremonySteps(room);
      const k = steps - 5;
      const step = room.phase === 'ended' ? steps - 1 : room.ceremonyStep;
      const through = Math.min(step, k);
      const cur = this.sortedPlayers(room, { throughFinalTask: through });
      const prevS = this.sortedPlayers(room, { throughFinalTask: Math.max(0, through - 1) });
      const prevScore = new Map(prevS.map(s => [s.p.id, s.score]));
      const titles = ['Der Stand vor dem Finale', ...Array.from({ length: k }, (_, i) => `Nach Finalaufgabe ${i + 1}`), 'Die Plätze dahinter', 'Platz 3', 'Platz 2', 'Der Sieger!'];
      view.ceremony = {
        step, steps, stepTitle: titles[Math.min(step, titles.length - 1)],
        standings: aud.role === 'player' && step < steps - 1 ? [] : cur.map((s, i) => ({ id: s.p.id, score: s.score, delta: through > 0 && step <= k ? s.score - (prevScore.get(s.p.id) ?? 0) : 0, place: i + 1 })),
        ...(room.teams && (aud.role !== 'player' || step === steps - 1) ? { teams: this.teamStand(room, id => cur.find(s => s.p.id === id)!.score).map((t, i) => ({ ...t, place: i + 1 })) } : {}),
      };
    }
    if (aud.role === 'player' && aud.pid) {
      const p = active.find(x => x.id === aud.pid);
      if (p) view.me = { id: p.id, recovery: p.recovery, score: hide ? null : p.score, rank: hide ? null : rankOf.get(p.id) ?? null };
    }
    if (aud.role === 'host') {
      view.host = {
        pin: room.hostPin, recoveries: Object.fromEntries(active.map(p => [p.id, p.recovery])), log: room.log.slice(-40), scoreLog: room.scoreLog.slice(-60),
        tilesLeft: Object.entries(room.tileStatus).filter(([, s]) => s === 'open').map(([id]) => id),
        planNext: this.planNextLabel(room), undo: this.undo.get(room)?.at(-1)?.label ?? null, undoFar: (u => !!u && u.spot !== this.spot(room))(this.undo.get(room)?.at(-1)), desks: this.deskCount.get(room.code) ?? 0, ...(room.pickRule ? { pickRule: room.pickRule } : {}), tvs: this.tvCount.get(room.code) ?? 0, ...(room.group ? { group: room.group.name } : {}),
      };
    }
    return view;
  }

  /** Zahl verbundener Fernseher je Raum – von der Verbindungsschicht gepflegt */
  tvCount = new Map<string, number>();
  deskCount = new Map<string, number>(); hostCount = new Map<string, number>();
  liveSet = new Set<string>(); // "ROOM:pid" – von der Verbindungsschicht gepflegt

  /** Programm der festen Show (für TV und Showmaster). */
  private teamViews(room: Room, hide: boolean): TeamView[] {
    const st = this.teamStand(room, id => room.players.find(p => p.id === id)?.score ?? 0);
    return (room.teams ?? []).map(t => { const i = st.findIndex(x => x.id === t.id); return { id: t.id, name: t.name, color: t.color, size: this.active(room).filter(p => p.teamId === t.id).length, score: hide || i < 0 ? null : st[i].score, rank: hide || i < 0 ? null : 1 + st.filter(x => x.score > st[i].score).length }; });
  }
  agenda(room: Room, aud?: Audience) {
    const list: NonNullable<View['room']['agenda']> = [];
    room.plan.forEach((s, i) => {
      const state: 'done' | 'now' | 'todo' = room.phase === 'ceremony' || room.phase === 'ended' || i < room.planIdx ? 'done' : i === room.planIdx && room.phase !== 'lobby' && room.phase !== 'intro' ? 'now' : 'todo';
      if (s === 'board') { list.push({ k: 'board', title: this.boardName(room), state }); return; }
      if (s === 'wall') { list.push({ k: 'round', title: 'Freie Spielwahl', state }); return; }
      const t = s.startsWith('tile:') ? this.tile(room, s.slice(5)) : undefined;
      if (t && room.format === 'random' && state === 'todo' && t.kind !== 'final' && aud && aud.role !== 'host') { list.push({ k: 'round', title: 'Überraschung', state }); return; }
      if (t) list.push({ k: t.kind === 'tile' ? 'round' : t.kind, title: t.title, icon: t.icon, mode: t.tasks[0]?.mode, tasks: t.tasks.filter(x => !x.practice).length, state });
    });
    return list;
  }
  private roundNumber(room: Room, idx: number): { n: number; of: number } {
    let n = 0, of = 0;
    room.plan.forEach((_, i) => { if (['round', 'wall'].includes(this.stepKind(room, i)!)) { of++; if (i <= idx) n++; } });
    return { n, of };
  }
  private actLabel(room: Room): string {
    if (room.flow === 'show') {
      switch (room.phase) {
        case 'lobby': return 'Lobby';
        case 'intro': return 'Eröffnung';
        case 'ceremony': case 'ended': return 'Siegerehrung';
        default: {
          const k = this.stepKind(room, Math.max(0, room.planIdx));
          if (k === 'board') return this.boardName(room);
          if (k === 'final') return this.finalName(room);
          if (k === 'surprise') return 'Überraschungsrunde';
          const r = this.roundNumber(room, room.planIdx); return `Runde ${r.n} von ${r.of}`;
        }
      }
    }
    switch (room.phase) {
      case 'lobby': return 'Lobby';
      case 'intro': return 'Eröffnung';
      case 'ceremony': case 'ended': return 'Siegerehrung';
      default: {
        const step = room.plan[Math.max(0, room.planIdx)];
        const idx = room.planIdx;
        const surprise = room.plan.indexOf('surprise');
        if (room.round && this.curTile(room)?.kind === 'final') return 'Akt 4 – ' + this.finalName(room);
        if (room.round && this.curTile(room)?.kind === 'surprise') return 'Akt 2 – Überraschungsrunde';
        if (idx < surprise || surprise < 0) return step === 'board' ? this.boardName(room) : 'Akt 1 – Spielwand';
        if (idx === surprise) return 'Akt 2 – Überraschungsrunde';
        return 'Akt 3 – Die Jagd';
      }
    }
  }
  /** Name des Finales: bei der Gruppenabstimmung der Rundentitel (z. B. „Grafrather-Konsens“), sonst FINAL LOCK. */
  finalName(room: Room): string { const f = this.bk(room).tiles.find(t => t.kind === 'final'); return f?.tasks.some(t => t.mode === 'vote') ? f.title || 'Konsens' : 'FINAL LOCK'; }
  /** Einheitliche Bezeichnung der Zwischenstände (Paketregel boardTitle, sonst „Zwischenstand“). */
  boardName(room: Room): string { const r = this.bk(room).rules; return r?.boardTitle || 'Zwischenstand'; }
  private planNextLabel(room: Room): string {
    const nxt = room.plan[room.planIdx + 1];
    if (nxt && nxt.startsWith('tile:')) { const t = this.tile(room, nxt.slice(5)); return t ? (t.kind === 'final' ? this.finalName(room) : t.kind === 'surprise' ? 'Überraschungsrunde' : `Runde: ${t.title}`) : 'nächste Runde'; }
    return nxt === 'wall' ? 'Spielwand' : nxt === 'board' ? this.boardName(room) : nxt === 'surprise' ? 'Überraschungsrunde' : nxt === 'final' ? this.finalName(room) : 'Siegerehrung';
  }

  private roundView(room: Room, c: Ctx, aud: Audience): RoundView {
    const tile = this.curTile(room)!;
    const r = c.round;
    const mode = MODES[c.task.mode];
    // Fragetext/Daten erst nach dem Start der Aufgabe
    const data = r.stage === 'intro' ? { preview: true, ...(c.task.mode === 'geo' ? { map: c.task.map, wait: r.waitUntil ? this.waiting(room, c) : null } : {}) } : mode.view(c, aud);
    const reveal = r.stage === 'reveal' ? this.revealView(r.result?.reveal, aud) : null;
    const facts = r.stage === 'intro' || room.rulesOpen ? mode.facts?.(c) : undefined, sh = r.stage === 'reveal' ? r.m?.show : null;
    const buzzer = buzzView(c, aud); let results: Record<string, number> | undefined;
    if (r.stage === 'reveal') {
      const key = this.scoreKey(room); results = Object.fromEntries(c.players.map(p => [p.id, 0]));
      for (const e of c.task.practice ? (r.result?.shown ?? []).map(x => ({ pid: x.pid, v: x.delta })) : room.scoreLog.filter(x => x.key === key).map(x => ({ pid: x.pid, v: x.applied }))) if (e.pid in results) results[e.pid] += e.v;
    }
    return {
      rid: this.rid(r), ...(r.quick ? { quick: true } : {}), ...(r.goAt ? { goAt: r.goAt } : {}), ...(room.rulesOpen ? { rules: true } : {}), ...(r.card ? { card: true } : {}), ...(facts ? { facts } : {}), ...(sh ? { show: { n: sh.n, of: sh.of } } : {}), tileId: tile.id, title: tile.title, topic: tile.topic, icon: tile.icon, color: tile.color, mode: c.task.mode, kind: tile.kind,
      blurb: tile.blurb, taskIndex: r.taskIndex, taskCount: tile.tasks.length, practice: !!c.task.practice,
      scoredIndex: c.task.practice ? 0 : tile.tasks.slice(0, r.taskIndex + 1).filter(x => !x.practice).length, scoredCount: tile.tasks.filter(x => !x.practice).length, stage: r.stage,
      deadline: r.deadline, pausedLeft: r.pausedLeft, stageSeconds: r.stageSeconds,
      points: c.task.mode === 'unique' && c.rules?.uniquePoints ? c.rules.uniquePoints : mode.maxPoints(c.task, c.rules), data, reveal, ...(buzzer ? { buzzer } : {}), ...(results ? { results } : {}),
      ...(aud.role === 'host' && r.stage === 'intro' && mode.propose ? { assign: mode.propose(c) ?? undefined } : {}),
    };
  }
  /** Medien (Bild-Stufen, Audio) – nur mit dem rundenspezifischen Schlüssel aus der TV-/Showmaster-Ansicht, Bildstufen nie weiter als bereits gezeigt. */
  mediaFor(room: Room, token: string, name: string): { mime: string; data: Buffer } | null {
    const c = this.ctx(room, Date.now()); if (!c || room.phase !== 'round' || mediaToken(room, c.round) !== token) return null;
    const t: any = c.task; const done = c.round.stage === 'reveal' || c.round.stage === 'locked';
    let uri: string | undefined;
    if (name === 'solution') uri = c.round.stage === 'reveal' ? t.image : undefined;
    else if (t.mode === 'match') { const m = /^([LR])([0-5])$/.exec(name), i = m ? Number(m[2]) : -1; if (m && c.round.stage !== 'intro') uri = m[1] === 'L' ? t.pairs[matchMix(c).L[i]]?.leftImg : t.pairs[matchMix(c).R[i]]?.rightImg; }      // L und R zählen nach Anzeigeplatz, verrät also keine Zuordnung
    else if (t.mode === 'lineup') uri = lineupImage(t, name);
    else if (t.mode === 'pixel') { const m = /^l([0-4])$/.exec(name); if (m && (done || Number(m[1]) <= (c.round.m?.level ?? 0))) uri = t.levels[Number(m[1])]; }
    else if (t.mode === 'sound') { if (name === 'a1' && c.round.stage !== 'intro') uri = t.audio; else if (name === 'a2' && c.round.stage !== 'intro' && ((c.round.m?.phase ?? 0) >= 1 || done)) uri = t.audio2 ?? t.audio; }
    else if (t.mode === 'hilo') uri = hiloImage(t, c.round.m, done, name);
    const mm = uri ? /^data:([a-z0-9.+\/-]+);base64,(.+)$/i.exec(uri) : null;
    return mm ? { mime: mm[1], data: Buffer.from(mm[2], 'base64') } : null;
  }
  private revealView(rev: any, _aud: Audience) { return rev ?? null; }
}

