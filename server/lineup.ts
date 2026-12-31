// AUS DER REIHE – reihum sucht sich jeder eine Karte aus und legt sie an die richtige Stelle.
//  'line' (Wachsende Reihe): Die Karte kommt zwischen die liegenden Karten; mit jeder richtigen Karte gibt es mehr Stellen.
//  'rank' (Rangliste): feste Plätze 1…n; 'exact' = genau den Platz treffen, 'between' = nur zwischen die bekannten Karten legen.
// Regeln: Wer am wenigsten Punkte hat, beginnt. Richtig = Karte bleibt liegen, Wert wird gezeigt, Punkte. Falsch oder Zeit um = ein Leben weg,
// die Karte geht zurück in die Auswahl; Wert, richtige und gewählte Stelle bleiben geheim. Ohne Leben ist man raus.
// Ende: alle Karten liegen, oder niemand hat mehr Leben. Wer dann noch Leben hat, bekommt den Bonus.
import type { LineupTask } from '../shared/types';
import type { Ctx, ModeImpl, SubmitResult } from './modes';
import { validSlots } from './hilo';
import { mediaToken } from './newmodes2';
import { lineupSecs } from '../shared/scoring';
import { rng, shuffled } from '../shared/util';

const err = (e: string): SubmitResult => ({ ok: false, err: e });
const SHOW = 4, SHOW_MISS = 2.5;
const T = (c: Ctx) => c.task as LineupTask;
/** Karten in richtiger Reihenfolge; gleiche Werte behalten ihre Eingabereihenfolge. */
const sorted = (t: LineupTask) => t.items.map((_, i) => i).sort((a, b) => t.items[a].value - t.items[b].value || a - b);
/** Plätze (0-basiert), auf denen eine Karte der Rangliste richtig liegt – bei geteilten Rängen mehrere. */
export function rankPlaces(t: LineupTask, i: number): number[] { return sorted(t).flatMap((x, p) => (t.items[x].value === t.items[i].value ? [p] : [])); }
const isExact = (t: LineupTask) => t.variant === 'rank' && t.place === 'exact';
const alive = (c: Ctx, id: string) => (c.round.m.lives[id] ?? 0) > 0 && c.players.some(p => p.id === id);

/** Richtige Stellen für eine Karte: bei exakter Rangliste freie Plätze, sonst Lücken zwischen den liegenden Karten. */
function goodSlots(c: Ctx, i: number): number[] {
  const t = T(c), m = c.round.m;
  if (isExact(t)) return rankPlaces(t, i).filter(p => m.at[p] === undefined);
  return validSlots(m.line.map((x: number) => t.items[x].value), t.items[i].value);
}
function put(c: Ctx, i: number, slot: number) {
  const t = T(c), m = c.round.m;
  if (t.variant === 'rank') { const free = rankPlaces(t, i).filter(p => m.at[p] === undefined); m.at[isExact(t) && free.includes(slot) ? slot : free[0]] = i; m.line = Object.keys(m.at).map(Number).sort((a, b) => a - b).map(p => m.at[p]); }
  else m.line.splice(slot, 0, i);
  m.pool = m.pool.filter((x: number) => x !== i);
}
/** Karte wieder in die Auswahl (nur bei einer Korrektur des Showmasters). */
function takeBack(c: Ctx, i: number) {
  const m = c.round.m; if (T(c).variant === 'rank') { for (const p of Object.keys(m.at)) if (m.at[p] === i) delete m.at[p]; }
  m.line = m.line.filter((x: number) => x !== i); if (!m.pool.includes(i)) m.pool.push(i);
}
function nextTurn(c: Ctx): boolean {
  const m = c.round.m, left = m.order.filter((id: string) => alive(c, id)); m.k++; m.pick = null; m.slot = null; m.res = null;
  if (!m.pool.length || !left.length) return false;
  for (let s = 1; s <= m.order.length; s++) { const i = (m.ti + s) % m.order.length; if (alive(c, m.order[i])) { m.ti = i; return true; } }
  return false;
}

export const lineup: ModeImpl = {
  maxPoints: t => (t as LineupTask).points,
  facts: c => ({ points: T(c).points, bonus: T(c).bonus, lives: T(c).lives }),
  begin(c) {
    const t = T(c), start = Math.min(t.start, t.items.length - 1);
    const order = c.players.slice().sort((a, b) => a.score - b.score || a.joinedOrder - b.joinedOrder).map(p => p.id);
    c.round.m = { k: 1, line: [start], at: t.variant === 'rank' ? { [rankPlaces(t, start)[0]]: start } : {}, pool: shuffled(t.items.map((_, i) => i).filter(i => i !== start), rng(c.room.seed + c.round.taskIndex * 7919 + t.items.length)), order, ti: 0, lives: Object.fromEntries(order.map(i => [i, t.lives])), pick: null, slot: null, res: null, stat: {} };
    c.setStage('open', lineupSecs(t));
  },
  advance(c) {
    const t = T(c), m = c.round.m;
    if (c.round.stage === 'open') {
      const pid = m.order[m.ti], s = (m.stat[pid] ??= { n: 0, ok: 0 }), ok = m.pick !== null && m.slot !== null && goodSlots(c, m.pick).includes(m.slot); s.n++;
      const card = m.slot === null ? null : m.pick;
      if (ok) { s.ok++; put(c, m.pick, m.slot); } else m.lives[pid]--;
      m.res = { pid, ok, card, late: m.slot === null, out: m.lives[pid] <= 0 }; if (!ok) m.slot = null;      /* falsch: die gewählte Stelle erfährt niemand */ c.setStage('bet', ok ? SHOW : SHOW_MISS); return;
    }
    if (c.round.stage === 'bet') { if (nextTurn(c)) c.setStage('open', lineupSecs(t)); else c.setStage('locked', null); return; }
    c.setStage('locked', null);
  },
  submit(c, pid, payload) {
    const t = T(c), m = c.round.m; if (c.round.stage !== 'open') return err('closed');
    if (payload?.k !== undefined && Number(payload.k) !== m.k) return err('closed');
    if (m.order[m.ti] !== pid) return err('not_your_turn');
    if (m.slot !== null) return m.pick === payload?.card && m.slot === payload?.slot ? { ok: true, dup: true } : err('already_submitted');
    const card = Number(payload?.card); if (!m.pool.includes(card)) return err('invalid');
    if (payload.slot === undefined || payload.slot === null) { m.pick = card; return { ok: true }; }      // Karte gewählt: der Fernseher zeigt sie schon
    const s = Number(payload.slot), max = isExact(t) ? t.items.length - 1 : m.line.length;
    if (!Number.isInteger(s) || s < 0 || s > max || (isExact(t) && m.at[s] !== undefined)) return err('invalid');
    m.pick = card; m.slot = s; return { ok: true };
  },
  answered(c, pid) { const m = c.round.m; return c.round.stage !== 'open' || (m.slot !== null && m.order[m.ti] === pid); },
  complete(c) { return c.round.stage === 'open' && c.round.m.slot !== null; },
  score(c) {
    const t = T(c), m = c.round.m;
    const rows = c.players.map(p => { const s = m.stat[p.id] ?? { n: 0, ok: 0 }, live = (m.lives[p.id] ?? 0) > 0, bonus = live && s.ok > 0 ? t.bonus : 0; return { pid: p.id, ok: s.ok, n: s.n, alive: live, bonus, points: s.ok * t.points + bonus, correct: s.ok > 0 }; });
    return { entries: rows.filter(r => r.n).map(r => ({ pid: r.pid, delta: r.points, label: `${r.ok} von ${r.n} richtig${r.bonus ? ', überlebt' : ''}` })),
      reveal: { explain: t.explain, rows, unit: t.unit, variant: t.variant, media: mediaToken(c.room, c.round), asof: t.asof, items: sorted(t).map((i, p) => ({ i, name: t.items[i].name, value: t.items[i].value, note: t.items[i].note ?? null, img: !!t.items[i].image, open: m.pool.includes(i), place: p })) } };
  },
  view(c, a) {
    const t = T(c), m = c.round.m, open = c.round.stage === 'open', done = c.round.stage === 'bet', val = (i: number) => ({ i, name: t.items[i].name, value: t.items[i].value, note: t.items[i].note ?? null, img: !!t.items[i].image }), hid = (i: number) => ({ i, name: t.items[i].name, value: null, img: !!t.items[i].image });
    const base: any = { prompt: t.prompt, variant: t.variant, place: isExact(t) ? 'exact' : 'between', unit: t.unit, asof: t.asof ?? null, lowLabel: t.lowLabel ?? (t.variant === 'rank' ? 'Platz 1' : 'weniger'), highLabel: t.highLabel ?? (t.variant === 'rank' ? `Platz ${t.items.length}` : 'mehr'), points: t.points, bonus: t.bonus, maxLives: t.lives, k: m.k, total: t.items.length,
      line: m.line.map(val), pool: m.pool.map(hid), pick: m.pick, slot: a.role === 'player' && a.pid !== m.order[m.ti] ? null : m.slot, turn: open || done ? m.order[m.ti] : null, order: m.order, lives: m.lives, res: m.res, media: t.items.some(i => i.image) ? mediaToken(c.room, c.round) : undefined, playerCount: c.players.length };
    if (t.variant === 'rank') base.at = Object.fromEntries(Object.entries(m.at).map(([p, i]) => [p, val(i as number)]));
    if (a.role === 'host' && open && m.pick !== null) { const g = goodSlots(c, m.pick), x = t.items[m.pick]; base.solution = isExact(t) ? `${x.name}: Platz ${g.map(p => p + 1).join(' oder ')}` : `${x.name}: ${t.variant === 'rank' ? 'Platz ' : ''}${x.value.toLocaleString('de-DE', { useGrouping: t.unit !== '' && !/jahr/i.test(t.unit) })} ${t.unit}`.trim() + `, Stelle ${g.map(p => p + 1).join(' oder ')}`; }
    return base;
  },
};
/** Eingriff des Showmasters: Zug überspringen (kostet kein Leben) oder die letzte Entscheidung umdrehen. */
export function lineupHost(c: Ctx, op: 'skip' | 'ok' | 'no'): boolean {
  const m = c.round.m, t = T(c); if (c.task.mode !== 'lineup') return false;
  if (op === 'skip') { if (c.round.stage !== 'open') return false; if (nextTurn(c)) c.setStage('open', lineupSecs(t)); else c.setStage('locked', null); return true; }
  const r = m.res; if (c.round.stage !== 'bet' || !r || r.card === null || r.ok === (op === 'ok')) return false;
  const s = m.stat[r.pid];
  if (op === 'ok') { s.ok++; m.lives[r.pid]++; r.ok = true; put(c, r.card, goodSlots(c, r.card)[0]); } else { s.ok--; m.lives[r.pid]--; r.ok = false; m.slot = null; takeBack(c, r.card); }
  r.out = m.lives[r.pid] <= 0;
  c.setStage('bet', r.ok ? SHOW : SHOW_MISS); return true;
}
/** Kartenbilder dürfen jederzeit gezeigt werden: Alle Karten liegen offen zur Auswahl, geheim ist nur der Wert. */
export const lineupImage = (t: LineupTask, name: string): string | undefined => { const x = /^i(\d+)$/.exec(name); return x ? t.items[Number(x[1])]?.image : undefined; };
