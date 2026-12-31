// Buzzer für DIE VERBINDUNG, PIXELPANIK, TONSPUR und VERDREHTE WELT.
// Legt sich um einen bestehenden Modus: Hinweise/Stufen laufen unverändert weiter, nur die Eingabe wird durch den Buzzer ersetzt.
//
// Fairness: Jedes Handy gleicht seine Uhr mit dem Server ab und schickt den geschätzten Druckzeitpunkt samt Ungenauigkeit mit.
// Der Server begrenzt diese Angabe (nie in der Zukunft, höchstens 800 ms zurück) und wartet ein kurzes Fenster auf Nachzügler.
// Liegen Drücke näher beieinander, als sich messen lässt, entscheidet das Los – nie der Punktestand.
import { randomInt } from 'node:crypto';
import type { BuzzerOpts, BuzzerView, TaskDef } from '../shared/types';
import { LINK_POINTS, pixelPts, SOUND_POINTS, twistPoints } from '../shared/scoring';
import { DEFAULT_BUZZER } from '../shared/validate';
import type { Audience, Ctx, ModeImpl, SubmitResult } from './modes';

export const BUZZER_MODES = ['link', 'pixel', 'sound', 'twist'];
export const DECIDE_MS = 150;
/** Bis zu diesem Abstand gilt eine Entscheidung als „knapp“ und wird mit Zeiten gezeigt (sofern genau genug gemessen). */
const CLOSE_MS = 250;
const MAX_BACKDATE = 800;
const MIN_TIE = 3;

interface Press { pid: string; at: number; u: number }
export interface Bz {
  o: BuzzerOpts; gen: number; open: boolean; openAt: number; press: Press[]; decideAt: number | null;
  active: string | null; queue: string[]; tried: string[]; left: number | null; worth: number; answerUntil: number | null;
  close: { order: { pid: string; d: number }[]; lot: boolean } | null;
  judged: { pid: string; ok: boolean; points: number; level: number | null }[];
}
/** Für Tests austauschbar: Los zwischen gleichauf liegenden Spielern. */
export const lot = { pick: (n: number) => randomInt(n) };

const bzOf = (c: Ctx): Bz | null => c.round.m?.bz ?? null;
const levelOf = (c: Ctx): number | null => c.task.mode === 'link' || c.task.mode === 'pixel' ? c.round.m.level ?? 0 : c.task.mode === 'sound' ? c.round.m.phase ?? 0 : null;
/** Aktuell erreichbare Punkte: je nach Modus nach Hinweis, Bildstufe, Durchlauf oder Zeit. */
export function worthNow(c: Ctx, at = c.now): number {
  const t = c.task as TaskDef, l = levelOf(c) ?? 0;
  if (t.mode === 'link') return LINK_POINTS[l];
  if (t.mode === 'pixel') return pixelPts(c.rules)[l];
  if (t.mode === 'sound') return SOUND_POINTS[l];
  if (t.mode === 'twist') { const left = bzOf(c)?.left ?? (c.round.deadline !== null ? c.round.deadline - at : c.round.pausedLeft ?? 0); return twistPoints(t.points, Math.max(0, t.seconds * 1000 - left), t.seconds); }
  return 0;
}
const mates = (c: Ctx, pid: string) => { const tm = c.players.find(p => p.id === pid)?.teamId; return tm ? c.players.filter(p => p.teamId === tm).map(p => p.id) : [pid]; };
const eligible = (c: Ctx, b: Bz) => c.players.filter(p => !b.tried.includes(p.id));

function hold(c: Ctx, b: Bz) {
  if (b.left !== null) return;
  const r = c.round;
  b.left = r.deadline !== null ? Math.max(0, r.deadline - c.now) : r.pausedLeft; r.deadline = null; r.pausedLeft = null;
}
function reopen(c: Ctx, b: Bz) {
  const r = c.round;
  b.active = null; b.press = []; b.decideAt = null; b.queue = []; b.close = null; b.answerUntil = null;
  if (b.left !== null) { const left = Math.max(2000, b.left); if (c.room.frozen) r.pausedLeft = left; else r.deadline = c.now + left; b.left = null; }
  r.stage = 'open'; b.open = true; b.openAt = c.now; b.gen++;
}
function activate(c: Ctx, b: Bz, pid: string) { b.active = pid; b.open = false; b.decideAt = null; b.answerUntil = c.now + b.o.answerSeconds * 1000; }

/** Wer war zuerst? Messbar früher gewinnt; alles innerhalb der Messungenauigkeit geht ins Los. */
export function rankPresses(press: Press[]): { order: string[]; lot: boolean; close: Bz['close'] } {
  const s = press.slice().sort((x, y) => x.at - y.at); const first = s[0];
  const tied = s.filter(p => p.at - first.at <= Math.max(MIN_TIE, p.u + first.u));
  const win = tied.length > 1 ? tied[lot.pick(tied.length)] : first;
  const order = [win, ...s.filter(p => p !== win)];
  const isLot = tied.length > 1; const near = s.filter(p => p.at - first.at <= CLOSE_MS);
  const close = near.length < 2 ? null : isLot ? { lot: true, order: [win, ...tied.filter(p => p !== win)].map(p => ({ pid: p.pid, d: 0 })) } : { lot: false, order: near.map(p => ({ pid: p.pid, d: Math.round(p.at - first.at) })) };
  return { order: order.map(p => p.pid), lot: isLot, close };
}
function decide(c: Ctx, b: Bz) {
  const res = rankPresses(b.press); b.close = res.close; b.queue = res.order.slice(1); activate(c, b, res.order[0]);
}
/** Vom Ticker aufgerufen: Entscheidungsfenster abgelaufen? */
export function buzzTick(c: Ctx): boolean {
  const b = bzOf(c); if (!b || b.decideAt === null || c.now < b.decideAt || c.round.stage !== 'open') return false;
  decide(c, b); return true;
}

function press(c: Ctx, b: Bz, pid: string, payload: any): SubmitResult {
  if (c.round.stage !== 'open' || !b.open) return { ok: false, err: b.active ? 'other_active' : 'closed' };
  if (c.room.frozen) return { ok: false, err: 'paused' };
  if (b.tried.includes(pid)) return { ok: false, err: 'already_tried' };
  if (b.press.some(p => p.pid === pid)) return { ok: true, dup: true };                 // Mehrfachdruck zählt einmal
  if (payload.gen !== undefined && Number(payload.gen) !== b.gen) return { ok: false, err: 'closed' };   // verspätete Nachricht einer früheren Freigabe
  const u = Math.max(1, Math.min(60, Number(payload.u) || 60)); const raw = Number(payload.at);
  const at = Number.isFinite(raw) ? Math.max(c.now - MAX_BACKDATE, Math.min(c.now, raw)) : c.now;
  if (at < b.openAt - u) return { ok: false, err: 'too_early' };
  if (!b.press.length) { b.worth = worthNow(c); hold(c, b); b.decideAt = c.now + DECIDE_MS; }
  b.press.push({ pid, at, u });
  if (b.press.length >= eligible(c, b).length) decide(c, b);
  return { ok: true };
}

/** Entscheidung des Showmasters über die mündliche Antwort. 'reveal' = Frage ist entschieden und kann aufgelöst werden. */
export function judge(c: Ctx, ok: boolean): 'reveal' | 'open' | 'next' | null {
  const b = bzOf(c); if (!b || !b.active) return null;
  const pid = b.active; b.judged.push({ pid, ok, points: ok ? b.worth : -b.o.minus, level: levelOf(c) });
  if (ok) { b.active = null; b.open = false; c.setStage('locked', null); return 'reveal'; }
  b.tried.push(...mates(c, pid).filter(x => !b.tried.includes(x)));
  const nxt = b.o.wrong === 'next' ? b.queue.find(p => !b.tried.includes(p)) : undefined;
  if (b.o.wrong === 'end' || !eligible(c, b).length) { b.active = null; b.open = false; c.setStage('locked', null); return 'reveal'; }
  if (nxt) { b.queue = b.queue.filter(p => p !== nxt); b.close = null; activate(c, b, nxt); return 'next'; }
  reopen(c, b); return 'open';
}
export function buzzHost(c: Ctx, op: 'open' | 'lock' | 'give', pid?: string): boolean {
  const b = bzOf(c); if (!b || c.round.stage !== 'open') return false;
  if (op === 'open') { hold(c, b); reopen(c, b); return true; }
  if (op === 'lock') { hold(c, b); b.open = false; b.active = null; b.press = []; b.decideAt = null; return true; }
  if (!pid || !c.players.some(p => p.id === pid)) return false;
  if (!b.active && !b.press.length) { b.worth = worthNow(c); hold(c, b); }
  b.close = null; activate(c, b, pid); return true;
}

export function buzzable(base: ModeImpl): ModeImpl {
  return {
    ...base,
    begin(c) {
      const o = buzzerOpts(c); base.begin(c);
      if (o?.on) c.round.m.bz = { o, gen: 1, open: true, openAt: c.now, press: [], decideAt: null, active: null, queue: [], tried: [], left: null, worth: 0, answerUntil: null, close: null, judged: [] } satisfies Bz;
    },
    advance(c) {
      const b = bzOf(c); if (!b) return base.advance(c);
      if (b.active || b.press.length || !b.open) { b.active = null; b.press = []; b.decideAt = null; b.left = null; b.close = null; c.setStage('locked', null); b.open = false; return; }   // „Beenden“ während einer Antwort
      base.advance(c); if (c.round.stage !== 'open') b.open = false;
    },
    submit(c, pid, payload) { const b = bzOf(c); return b ? (payload?.buzz ? press(c, b, pid, payload) : { ok: false, err: 'buzzer_only' }) : payload?.buzz ? { ok: false, err: 'no_buzzer' } : base.submit(c, pid, payload); },
    answered(c, pid) { const b = bzOf(c); return b ? c.round.stage !== 'open' : base.answered(c, pid); },
    complete(c) { return bzOf(c) ? false : !!base.complete?.(c); },
    blockReveal(c) { return bzOf(c) ? false : !!base.blockReveal?.(c); },
    score(c) {
      const b = bzOf(c); if (!b) return base.score(c);
      const r = base.score(c); const t = c.task as any;
      const rows = c.players.map(p => { const j = b.judged.find(x => x.pid === p.id); return { pid: p.id, answer: j?.ok ? t.answer : null, buzzed: !!j, level: j?.level ?? null, phase: j?.level ?? null, correct: !!j?.ok, points: j?.points ?? 0 }; }).sort((x, y) => y.points - x.points);
      return { entries: b.judged.filter(j => j.points !== 0).map(j => ({ pid: j.pid, delta: j.points, label: j.ok ? 'Gebuzzert und richtig' : 'Gebuzzert, aber falsch' })), reveal: { ...r.reveal, rows, buzzer: true } };
    },
  };
}
export function buzzerOpts(c: Ctx): BuzzerOpts | null {
  const o = (c.round.m?.buzzerSet as BuzzerOpts | undefined) ?? c.tile?.buzzer ?? null, by = c.task.answerBy;
  return !by || c.round.m?.buzzerNow ? o : { ...(o ?? DEFAULT_BUZZER), on: by === 'buzzer' };       // Antwortart je Frage; eine Entscheidung des Showmasters geht vor
}
export function buzzView(c: Ctx, a: Audience): BuzzerView | undefined {
  if (!BUZZER_MODES.includes(c.task.mode)) return undefined;
  if (c.round.stage === 'intro') { const o = buzzerOpts(c); return o?.on || a.role === 'host' ? { on: !!o?.on, opts: o ?? undefined, gen: 0, open: false, active: null, worth: 0, tried: [], close: null, answerUntil: null, state: 'locked' } : undefined; }
  const b = bzOf(c); if (!b) return undefined;
  const mine = a.pid; const st = c.round.stage;
  const state = st !== 'open' ? 'locked' : b.active ? (b.active === mine ? 'me' : mine && b.tried.includes(mine) ? 'out' : 'other') : mine && b.tried.includes(mine) ? 'out' : mine && b.press.some(p => p.pid === mine) ? 'pressed' : b.open ? 'ready' : 'locked';
  return { on: true, opts: b.o, gen: b.gen, open: b.open && !b.press.length, active: b.active, worth: b.active || b.press.length ? b.worth : st === 'open' ? worthNow(c) : 0, tried: b.tried, close: b.close, answerUntil: b.answerUntil, state };
}
