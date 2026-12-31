// HIGHER OR LOWER – zwei Varianten mit denselben Karten (Name + Zahlenwert):
//  'compare' (Vergleich): Ist die nächste Karte höher oder niedriger? Alle tippen gleichzeitig. Gleicher Wert: beide Tipps richtig.
//  'place'   (Einordnen): Reihum eine Karte in die Reihe legen. Zwei Fehler und man ist raus. Gleicher Wert: jede angrenzende Stelle gilt.
import type { HiloTask } from '../shared/types';
import type { Ctx, ModeImpl, SubmitResult } from './modes';
import { mediaToken } from './newmodes2';

const err = (e: string): SubmitResult => ({ ok: false, err: e });
export const HILO_LIVES = 2;
const SHOW = 5;
/** Alle Stellen (0…n), an denen ein Wert in einer aufsteigend sortierten Reihe richtig liegt. */
export function validSlots(line: number[], v: number): number[] {
  const out: number[] = [];
  for (let s = 0; s <= line.length; s++) if ((s === 0 || line[s - 1] <= v) && (s === line.length || v <= line[s])) out.push(s);
  return out;
}
const T = (c: Ctx) => c.task as HiloTask;
const addPts = (c: Ctx, pid: string, ok: boolean) => { const s = (c.round.m.stat[pid] ??= { n: 0, ok: 0 }); s.n++; if (ok) s.ok++; };

/** Nächster Zug beim Einordnen – beendet die Runde nur nach vollständigen Durchgängen, damit alle gleich oft dran sind. */
function nextTurn(c: Ctx): boolean {
  const m = c.round.m, t = T(c); m.k++;
  const alive = (id: string) => (m.lives[id] ?? 0) > 0 && c.players.some(p => p.id === id);
  if (m.k >= t.items.length || !m.order.some(alive)) return false;
  for (let i = m.ti + 1; i < m.order.length; i++) if (alive(m.order[i])) { m.ti = i; return true; }
  if (t.items.length - m.k < m.order.filter(alive).length) return false;               // reicht nicht mehr für einen vollen Durchgang
  m.ti = m.order.findIndex(alive); return true;
}

export const hilo: ModeImpl = {
  maxPoints: t => (t as HiloTask).points,
  begin(c) {
    const t = T(c); const ids = c.players.map(p => p.id); const off = ids.length ? c.round.taskIndex % ids.length : 0;
    c.round.m = { k: 1, line: [0], order: [...ids.slice(off), ...ids.slice(0, off)], ti: 0, lives: Object.fromEntries(ids.map(i => [i, HILO_LIVES])), g: {}, res: null, slot: null, stat: {} };
    c.setStage('open', t.seconds);
  },
  advance(c) {
    const t = T(c), m = c.round.m;
    if (c.round.stage === 'open') {
      if (t.variant === 'compare') {
        const a = t.items[m.k - 1].value, b = t.items[m.k].value; const right: string[] = [];
        for (const p of c.players) { const g = m.g[p.id]; const ok = !!g && (a === b || (g === 'hi') === (b > a)); addPts(c, p.id, ok); if (ok) right.push(p.id); }
        m.res = { right, dir: a === b ? 'eq' : b > a ? 'hi' : 'lo' };
      } else {
        const v = t.items[m.k].value, vals = m.line.map((i: number) => t.items[i].value), slots = validSlots(vals, v); const pid = m.order[m.ti];
        const ok = m.slot !== null && slots.includes(m.slot); addPts(c, pid, ok); if (!ok) m.lives[pid]--;
        m.res = { pid, ok, slot: m.slot, at: ok ? m.slot : slots[0] }; m.line.splice(m.res.at, 0, m.k);
      }
      c.setStage('bet', SHOW); return;
    }
    if (c.round.stage === 'bet') {
      m.res = null; m.slot = null; m.g = {};
      const more = t.variant === 'compare' ? ++m.k < t.items.length : nextTurn(c);
      if (more) c.setStage('open', t.seconds); else c.setStage('locked', null); return;
    }
    c.setStage('locked', null);
  },
  submit(c, pid, payload) {
    const t = T(c), m = c.round.m; if (c.round.stage !== 'open') return err('closed');
    if (payload?.k !== undefined && Number(payload.k) !== m.k) return err('closed');      // verspätete Nachricht zur vorigen Karte
    if (t.variant === 'compare') {
      const g = payload?.guess; if (g !== 'hi' && g !== 'lo') return err('invalid');
      if (m.g[pid]) return m.g[pid] === g ? { ok: true, dup: true } : err('already_submitted'); m.g[pid] = g; return { ok: true };
    }
    if (m.order[m.ti] !== pid) return err('not_your_turn');
    const s = Number(payload?.slot); if (!Number.isInteger(s) || s < 0 || s > m.line.length) return err('invalid');
    if (m.slot !== null) return m.slot === s ? { ok: true, dup: true } : err('already_submitted'); m.slot = s; return { ok: true };
  },
  answered(c, pid) { const m = c.round.m; return T(c).variant === 'compare' ? !!m.g?.[pid] : c.round.stage !== 'open' ? true : m.slot !== null && m.order[m.ti] === pid; },
  complete(c) { const m = c.round.m; return c.round.stage === 'open' && c.players.length > 0 && (T(c).variant === 'compare' ? c.players.every(p => !!m.g[p.id]) : m.slot !== null); },
  score(c) {
    const t = T(c), m = c.round.m; const rows = c.players.map(p => { const s = m.stat[p.id] ?? { n: 0, ok: 0 }; return { pid: p.id, ok: s.ok, n: s.n, points: s.ok * t.points, correct: s.ok > 0 }; });
    return { entries: rows.filter(r => r.n).map(r => ({ pid: r.pid, delta: r.points, label: `${r.ok} von ${r.n} richtig` })), reveal: { explain: t.explain, rows, unit: t.unit, variant: t.variant, media: mediaToken(c.room, c.round), items: t.items.map((x, i) => ({ i, name: x.name, value: x.value, img: !!x.image })).sort((a, b) => a.value - b.value), asof: t.asof } };
  },
  view(c, a) {
    const t = T(c), m = c.round.m, done = c.round.stage === 'bet'; const card = (i: number, open: boolean) => ({ i, name: t.items[i].name, value: open ? t.items[i].value : null, img: !!t.items[i].image });
    const live = c.round.stage === 'open' || done; const k = Math.min(m.k, t.items.length - 1);
    const base: any = { prompt: t.prompt, variant: t.variant, unit: t.unit, asof: t.asof ?? null, lowLabel: t.lowLabel ?? 'weniger', highLabel: t.highLabel ?? 'mehr', points: t.points, k: m.k, total: t.items.length - 1, media: a.role === 'player' ? undefined : mediaToken(c.room, c.round), res: m.res, playerCount: c.players.length };
    if (t.variant === 'compare') { base.left = card(k - 1, true); base.right = live ? card(k, done) : null; base.answeredCount = c.players.filter(p => m.g[p.id]).length; if (done) base.guesses = m.g; if (a.pid) base.mine = m.g[a.pid] ?? null; }
    else { base.line = m.line.map((i: number) => card(i, true)); base.card = live && !done ? card(k, false) : null; base.newIdx = done ? m.k : null; base.turn = live ? m.order[m.ti] : null; base.slot = m.slot; base.lives = m.lives; }
    if (a.role === 'host' && live) base.solution = `${t.items[k].name}: ${t.items[k].value.toLocaleString('de-DE', { useGrouping: t.unit !== '' && !/jahr/i.test(t.unit) })} ${t.unit}`.trim();
    return base;
  },
};
/** Bild einer Karte: nur, wenn sie bereits auf dem Fernseher liegt. */
export function hiloImage(t: HiloTask, m: any, done: boolean, name: string): string | undefined { const x = /^i(\d+)$/.exec(name); return x && (done || Number(x[1]) <= (m?.k ?? 0)) ? t.items[Number(x[1])]?.image : undefined; }
