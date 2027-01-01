// Die sechs Spielmodi: Eingabe-Validierung, Stage-Übergänge, Wertung, Sichten.
import type { Stage, TaskDef, GeoTask, RankTask, EstimateTask, GlitchTask, CodeTask, UniqueTask, MatchTask, LinkTask, VoteTask, GlitchZone } from '../shared/types';
import { randomInt } from 'node:crypto';
import type { PlayerRec, Room, RoundState } from './model';
import {
  scoreGeo, scoreRank, scoreRankExact, rankVariantOf, rankSortSeconds, rankPairDetail, scoreClosest, scoreEstimate, scoreGlitch, scoreCode, codeMatches, groupUnique, scoreUnique, rankPairs,
  scoreMatch, speedBonus, placeBonus, clueSecs, validMatching, MATCH_PAIRS, MATCH_PAIR_POINTS, LINK_POINTS, linkMatch,
} from '../shared/scoring';
import { normText } from '../shared/util';
import { NEW_MODES } from './newmodes';
import { mediaToken, NEW_MODES2 } from './newmodes2';
import { buzzable } from './buzzer';
import { hilo } from './hilo';
import { lineup } from './lineup';
import { SCENES, diffZones, variantItems, type Scene } from '../shared/scenes';
import { parseNumber } from '../shared/util';

export interface Ctx {
  room: Room;
  round: RoundState;
  task: TaskDef;
  tile?: import('../shared/types').TileDef;
  now: number;
  players: PlayerRec[]; // aktive Spieler
  scenes: Record<string, Scene>;
  rules?: import('../shared/types').PackRules;
  setStage(stage: Stage, seconds: number | null): void;
}
export type Audience = { role: 'tv' | 'host' | 'player'; pid?: string };
export type SubmitResult = { ok: true; dup?: boolean; info?: any } | { ok: false; err: string };
export interface Draft { pid: string; delta: number; label: string }

export interface ModeImpl {
  begin(c: Ctx): void;
  /** Nächster Schritt, wenn Zeit abgelaufen / Host sperrt / alle fertig. */
  advance(c: Ctx): void;
  submit(c: Ctx, pid: string, payload: any): SubmitResult;
  hint?(c: Ctx, pid: string): SubmitResult;
  answered(c: Ctx, pid: string): boolean;
  score(c: Ctx): { entries: Draft[]; reveal: any };
  view(c: Ctx, a: Audience): any;
  /** Budget der Aufgabe (Maximalpunkte) */
  maxPoints(t: TaskDef, rules?: Ctx['rules']): number;
  /** Vorschlag für Sonderrollen (Duellanten, Entschärfer, Hochstapler) – der Showmaster kann ihn vor dem Start ändern */
  propose?(c: Ctx): { kind: string; need: number; pids: string[] } | null;
  /** wird auf allen Spielern erwartet, damit "alle fertig" gilt */
  complete?(c: Ctx): boolean;
  /** true = Auflösung noch nicht erlaubt (z. B. unklare Antworten warten auf die Host-Prüfung) */
  blockReveal?(c: Ctx): boolean;
  /** true = der Showmaster bestätigt immer selbst, es wird nie automatisch aufgelöst */
  confirm?: boolean;
  /** Auflösung in Schritten: so viel ist sofort zu sehen; every = weitere Schritte von selbst alle … ms, sonst auf Knopfdruck */
  steps?(c: Ctx, reveal: any): { n: number; of: number; every?: number };
  /** Zahlen für die Spielerklärung */
  facts?(c: Ctx): Record<string, any>;
}

const err = (e: string): SubmitResult => ({ ok: false, err: e });
const OK: SubmitResult = { ok: true };
const sameJson = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
const nm = (c: Ctx, pid: string) => c.players.find(p => p.id === pid)?.name ?? '?';
const balanceOf = (c: Ctx, pid: string) => c.room.players.find(p => p.id === pid)?.score ?? 0;

// =====================================================================
// GEO
// =====================================================================
/** Alle regulären Geo-Fragen: 60 Sekunden (Finale behält die hinterlegte Zeit, mindestens 60). */
export const GEO_SECONDS = 60;
const geoSeconds = (c: Ctx) => c.task.practice ? (c.task as GeoTask).seconds : Math.max(c.rules?.geoOwnTime ? 0 : GEO_SECONDS, (c.task as GeoTask).seconds);
const geo: ModeImpl = {
  maxPoints: t => (t as GeoTask).points,
  begin(c) { c.setStage('open', geoSeconds(c)); },
  advance(c) { c.setStage('locked', null); },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const lat = Number(payload?.lat), lon = Number(payload?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return err('invalid');
    const cur = c.round.pm[pid];
    const val = { lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 };
    if (cur) return sameJson(cur, val) ? { ok: true, dup: true } : err('already_submitted');
    c.round.pm[pid] = val;
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid],
  complete: c => c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]),
  steps: (_, rev) => ({ n: 0, of: rev.guesses.length, every: 2000 }),       // weitester Tipp zuerst, bester zuletzt
  score(c) {
    const t = c.task as GeoTask;
    const res = scoreGeo(c.round.pm, t.answer, t.points, c.players.length, t.map);
    const entries: Draft[] = Object.entries(res).map(([pid, r]) => ({ pid, delta: r.points, label: `${r.km.toLocaleString('de-DE')} km daneben` }));
    return {
      entries,
      reveal: {
        answer: t.answer, explain: t.explain, map: t.map,
        guesses: Object.entries(res).map(([pid, r]) => ({ pid, ...c.round.pm[pid], km: r.km, place: r.place, points: r.points }))
          .sort((a, b) => a.km - b.km),
      },
    };
  },
  view(c, a) {
    const t = c.task as GeoTask;
    const base: any = { prompt: t.prompt, map: t.map };
    if (a.role === 'player' && a.pid) base.mine = c.round.pm[a.pid] ?? null;
    if (c.round.stage === 'locked' || c.round.stage === 'reveal') {
      base.pins = c.players.filter(p => c.round.pm[p.id]).map(p => ({ pid: p.id, ...c.round.pm[p.id] }));
    }
    if (a.role === 'host') base.solution = t.answer.label;
    return base;
  },
};

// =====================================================================
// RANK
// =====================================================================
/** Anfangsreihenfolge der Karten: nie in der richtigen Reihenfolge (die gespeicherte Mischung wird bei Bedarf verschoben). */
export function shuffledPool(t: RankTask): number[] {
  const o = t.order.length === t.items.length ? t.order.slice() : t.items.map((_, i) => i);
  if (o.every((v, i) => v === i)) o.push(o.shift()!);
  return o;
}
/** Bedenkzeit seit dem Start der Frage; Pausen zählen nicht mit. */
const elapsed = (c: Ctx) => Math.max(0, (c.room.frozen && c.round.frozenAt ? c.round.frozenAt : c.now) - c.round.stageStartedAt);
const mixed = (n: number) => { const x = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = randomInt(i + 1); [x[i], x[j]] = [x[j], x[i]]; } return x; };
/** Mischt so lange, bis kein auffälliges Muster übrig ist und sich nichts von der letzten Frage wiederholt. Das Ergebnis liegt im Raum und ist damit für alle gleich, auch nach Neuverbindung. */
function mixFresh<T>(c: Ctx, make: () => T, sig: (x: T) => string, good: (x: T) => boolean): T {
  const mem = (c.room.mix ??= {}), k = c.task.mode; let x = make();
  for (let i = 0; i < 80 && (!good(x) || sig(x) === mem[k]); i++) x = make();
  mem[k] = sig(x); return x;
}
const rank: ModeImpl = {
  maxPoints: t => Math.round((t as RankTask).points * ((t as RankTask).variant === 'sort' ? 4 / 3 : 1)),
  begin(c) {
    const t = c.task as RankTask;
    const sort = rankVariantOf(t, c.rules) === 'sort';
    c.round.m = { step: 0, sort, ...(sort ? { pool: mixFresh(c, () => mixed(t.items.length), x => x.join(), x => x.filter((v, i) => v === i).length <= 1 && x.filter((v, i) => v === x.length - 1 - i).length < x.length - 1) } : {}) };
    c.setStage('open', sort ? rankSortSeconds(t) : t.secondsPerItem);
  },
  advance(c) {
    const t = c.task as RankTask;
    if (c.round.m.sort) { c.setStage('locked', null); return; }
    const step = c.round.m.step as number;
    if (step + 1 >= t.order.length) { c.setStage('locked', null); return; }
    c.round.m.step = step + 1;
    c.setStage('open', t.secondsPerItem);
  },
  submit(c, pid, payload) {
    const t = c.task as RankTask;
    if (c.round.m.sort) {   // Sortier-Variante: eine vollständige Reihenfolge (order[slot] = Begriff), nur einmal abgebbar
      if (c.round.stage !== 'open') return err('closed');
      const ord = payload?.order;
      if (!Array.isArray(ord) || ord.length !== t.items.length) return err('invalid');
      const nums = ord.map(Number);
      if (nums.some(x => !Number.isInteger(x) || x < 0 || x >= t.items.length) || new Set(nums).size !== t.items.length) return err('invalid');
      const cur = c.round.pm[pid];
      if (cur) return sameJson(cur.slots, nums) ? { ok: true, dup: true } : err('already_submitted');
      c.round.pm[pid] = { slots: nums, ms: elapsed(c) };
      return OK;
    }
    const step = Number(payload?.step), slot = Number(payload?.slot);
    if (!Number.isInteger(step) || !Number.isInteger(slot) || slot < 0 || slot >= t.items.length) return err('invalid');
    const pm = (c.round.pm[pid] ??= { slots: new Array(t.items.length).fill(-1) });
    const item = t.order[step];
    if (step < c.round.m.step || c.round.stage !== 'open') {
      // erneuter Versand einer bereits bestätigten Platzierung ist unkritisch
      if (step <= c.round.m.step && pm.slots[slot] === item) return { ok: true, dup: true };
      return err('closed');
    }
    if (step !== c.round.m.step) return err('wrong_step');
    if (pm.slots.includes(item)) return pm.slots[slot] === item ? { ok: true, dup: true } : err('already_submitted');
    if (pm.slots[slot] !== -1) return err('slot_taken');
    pm.slots[slot] = item;
    return OK;
  },
  answered(c, pid) {
    const t = c.task as RankTask;
    const pm = c.round.pm[pid];
    if (!pm) return false;
    if (c.round.m.sort) return true;
    if (c.round.stage === 'open') return pm.slots.includes(t.order[c.round.m.step]);
    return pm.slots.some((s: number) => s >= 0);
  },
  complete(c) {
    const t = c.task as RankTask;
    if (c.round.stage !== 'open') return false;
    if (c.round.m.sort) return c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]);
    const item = t.order[c.round.m.step];
    return c.players.length > 0 && c.players.every(p => c.round.pm[p.id]?.slots.includes(item));
  },
  score(c) {
    const t = c.task as RankTask, n = t.items.length;
    const fast = c.round.m?.sort ? speedBonus(c.players.flatMap(p => { const pm = c.round.pm[p.id]; return pm?.slots?.length === n && pm.slots.every((v: number, i: number) => v === i) ? [{ pid: p.id, ms: pm.ms ?? 0 }] : []; }), c.players.length, t.points) : {};
    const rows = c.players.map(p => {
      const slots: number[] = c.round.pm[p.id]?.slots ?? new Array(t.items.length).fill(-1);
      const r = c.round.m?.sort ? scoreRankExact(c.round.pm[p.id]?.slots, t.points) : scoreRank(c.round.pm[p.id]?.slots, t.points);
      return { pid: p.id, slots, correct: r.correct, total: r.total, bonus: fast[p.id]?.bonus ?? 0, speed: fast[p.id]?.place ?? null, ms: c.round.pm[p.id]?.ms ?? null, points: r.points + (fast[p.id]?.bonus ?? 0), placed: slots.filter(s => s >= 0).length, pairs: rankPairDetail(slots) };
    });
    return {
      entries: rows.filter(r => r.placed > 0 || r.points > 0).map(r => ({ pid: r.pid, delta: r.points, label: c.round.m?.sort ? `${r.correct} von 5 Begriffen auf der richtigen Position` : `${r.correct} von ${r.total} Paaren richtig` })),
      reveal: { scoring: c.round.m?.sort ? 'exact' : 'pairs', items: t.items, explain: t.explain, rows, topLabel: t.topLabel, bottomLabel: t.bottomLabel, perPair: Math.round(t.points / 10 * 10) / 10, perPos: Math.round(t.points / 5), maxPoints: t.points },
    };
  },
  view(c, a) {
    const t = c.task as RankTask;
    const step = c.round.m?.step ?? 0;
    const showItem = c.round.stage === 'open' || c.round.stage === 'locked' || c.round.stage === 'review';
    const base: any = {
      prompt: t.prompt, topLabel: t.topLabel, bottomLabel: t.bottomLabel, slots: t.items.length,
      variant: rankVariantOf(t, c.rules), points: t.points,
      step, steps: t.order.length,
      // Sortier-Variante: alle Begriffe in gemischter (nicht der richtigen) Reihenfolge, gleich für alle
      pool: c.round.m?.sort && (c.round.stage === 'open' || c.round.stage === 'locked') ? (c.round.m.pool ?? shuffledPool(t)).map((i: number) => ({ idx: i, text: t.items[i].text })) : null,
      item: c.round.stage === 'open' && !c.round.m?.sort ? t.items[t.order[step]].text : null,
      seen: showItem && !c.round.m?.sort ? t.order.slice(0, c.round.stage === 'open' ? step : t.order.length).map(i => t.items[i].text) : [],
    };
    if (a.role === 'player' && a.pid) {
      const pm = c.round.pm[a.pid];
      base.mine = (pm?.slots ?? new Array(t.items.length).fill(-1)).map((i: number) => (i >= 0 ? t.items[i].text : null));
      base.itemIndex = t.order[step];
    }
    if (a.role === 'host') base.solution = t.items.map(i => i.text);
    if (a.role === 'tv' && c.round.stage !== 'reveal') {
      // Fortschritt: Platzierungen je Spieler (Anzahl), ohne Inhalte
      base.counts = Object.fromEntries(c.players.map(p => [p.id, (c.round.pm[p.id]?.slots ?? []).filter((s: number) => s >= 0).length]));
    }
    return base;
  },
};

// =====================================================================
// ESTIMATE (SETZ AUF MICH)
// =====================================================================
/** Wirksame Einsatzstufen und Bonus: Paketregel überschreibt die Fragenwerte (nur wenn gesetzt). */
/** SETZ AUF MICH: höchstens die Hälfte des aktuellen Punktestands (abgerundet), auch im Finale. */
export const maxBetOf = (balance: number) => Math.max(0, Math.floor(balance / 2));
const betsOf = (c: Ctx) => (c.rules?.estimateBets?.length ? c.rules.estimateBets : (c.task as EstimateTask).bets);
const bonusOf = (c: Ctx) => Math.max(0, c.rules?.estimateBonus ?? 0);
/** Mit freiem Einsatz: Zeiten und Höchsteinsatz gelten für den ganzen Abend, nicht je Frage. */
export const GUESS_SECS = 40, BET_SECS = 35, PRACTICE_CREDIT = 1000;
const capOf = (c: Ctx) => c.rules?.betCap ?? 100;
/** Guthaben für Wetten. In der Probe gibt es Übungspunkte, der echte Stand bleibt unberührt. */
const creditOf = (c: Ctx, pid: string) => (c.rules?.allIn && c.task.practice ? PRACTICE_CREDIT : balanceOf(c, pid));
const allInMax = (c: Ctx, pid: string) => Math.max(0, Math.floor(creditOf(c, pid) * capOf(c) / 100));
const estimate: ModeImpl = {
  facts: c => ({ allIn: !!c.rules?.allIn, points: (c.task as EstimateTask).points, ...(capOf(c) < 100 ? { cap: capOf(c) } : {}) }),
  maxPoints: (t, r) => (t as EstimateTask).points + (r?.allIn ? 0 : 1) * Math.max(...(r?.estimateBets?.length ? r.estimateBets : (t as EstimateTask).bets)),
  begin(c) { c.setStage('open', c.rules?.allIn ? c.rules.estimateSecs?.[0] ?? GUESS_SECS : (c.task as EstimateTask).seconds); },
  /** Freier Einsatz: schätzen → Schätzungen ansehen (ohne Uhr, der Showmaster geht weiter) → wetten. Kann niemand setzen, entfällt die Wettphase. */
  advance(c) {
    const t = c.task as EstimateTask, all = !!c.rules?.allIn, any = c.players.some(p => c.round.pm[p.id]?.guess !== undefined);
    if (c.round.stage === 'open' && (!all || any)) c.setStage(all ? 'look' : 'bet', all ? null : t.betSeconds);
    else if (c.round.stage === 'look' && c.players.some(p => allInMax(c, p.id) > 0)) c.setStage('bet', c.rules?.estimateSecs?.[1] ?? BET_SECS);
    else c.setStage('locked', null);
  },
  submit(c, pid, payload) {
    const t = c.task as EstimateTask;
    const pm = (c.round.pm[pid] ??= {});
    if (c.round.stage === 'open') {
      const v = parseNumber(payload?.value);
      if (v === null || Math.abs(v) > 1e15) return err('invalid');
      if (pm.guess !== undefined) return pm.guess === v ? { ok: true, dup: true } : err('already_submitted');
      pm.guess = v;
      return OK;
    }
    if (c.round.stage === 'bet') {
      const amount = Number(payload?.amount);
      const target = String(payload?.target ?? '');
      if (!Number.isInteger(amount) || amount < 0) return err('invalid_bet');
      if (amount > 0) {
        if (c.rules?.allIn) { if (amount > allInMax(c, pid)) return err('not_enough_points'); }
        else if (c.rules?.betsFixed ? !betsOf(c).includes(amount) : amount > maxBetOf(balanceOf(c, pid))) return err(c.rules?.betsFixed ? 'invalid_bet' : 'not_enough_points');   // sonst höchstens 50 % des aktuellen Punktestands (abgerundet)
        if (c.round.pm[target]?.guess === undefined) return err('invalid_target');
      }
      const val = { amount, target: amount > 0 ? target : null };
      if (pm.bet) return sameJson(pm.bet, val) ? { ok: true, dup: true } : err('already_submitted');
      pm.bet = val;
      return OK;
    }
    return err('closed');
  },
  answered(c, pid) {
    const pm = c.round.pm[pid];
    return c.round.stage === 'bet' ? !!pm?.bet || (!!c.rules?.allIn && allInMax(c, pid) <= 0) : pm?.guess !== undefined;      // wer nichts setzen kann, hält niemanden auf
  },
  steps: (_, rev) => (rev.allIn ? { n: 0, of: 4 + rev.bets.length, every: 2600 } : { n: 0, of: 0 }),       // Lösung, Schätzungen, beste, Schätzpunkte, Wetten einzeln, neue Stände
  complete(c) {
    return (c.round.stage === 'open' || c.round.stage === 'bet') && c.players.length > 0 && c.players.every(p => estimate.answered(c, p.id));
  },
  score(c) {
    const t = c.task as EstimateTask;
    const guesses: Record<string, number> = {};
    for (const [pid, pm] of Object.entries<any>(c.round.pm)) if (pm.guess !== undefined && c.players.some(p => p.id === pid)) guesses[pid] = pm.guess;
    const allIn = !!c.rules?.allIn, res = allIn ? scoreClosest(guesses, t.answer, t.points) : scoreEstimate(guesses, t.answer, t.points, c.players.length);
    const winners = Object.entries(res).filter(([, r]) => r.best).map(([pid]) => pid);
    const bonus = allIn ? 0 : bonusOf(c);
    const entries: Draft[] = Object.entries(res).map(([pid, r]) => ({ pid, delta: r.points + (r.best ? bonus : 0), label: `Schätzung Platz ${r.place}${r.best && bonus ? ` · Bonus +${bonus}` : ''}` }));
    const bets: any[] = [];
    for (const p of c.players) {
      let b = c.round.pm[p.id]?.bet;
      if (b && allIn) b = { ...b, amount: Math.min(b.amount, Math.max(0, creditOf(c, p.id))) };           // Guthaben = Stand vor dieser Wertung: nie unter null durch eine Wette
      if (!b || b.amount <= 0) continue;
      const have = balanceOf(c, p.id) + (res[p.id]?.points ?? 0) + (res[p.id]?.best ? bonus : 0);
      const won = winners.includes(b.target);
      const delta = won ? b.amount : allIn || c.rules?.betsFixed ? -b.amount : -Math.min(b.amount, Math.max(0, have));
      entries.push({ pid: p.id, delta, label: `${won ? 'Einsatz gewonnen' : 'Einsatz verloren'} (${b.amount} auf ${nm(c, b.target)})` });
      bets.push({ pid: p.id, target: b.target, amount: b.amount, won, delta });
    }
    return {
      entries,
      reveal: {
        answer: t.answer, unit: t.unit, explain: t.explain, winners, ...(allIn ? { allIn: true, points: t.points, before: Object.fromEntries(c.players.map(p => [p.id, creditOf(c, p.id)])) } : {}),
        guesses: Object.entries(res).map(([pid, r]) => ({ pid, value: guesses[pid], place: r.place, points: r.points, bonus: r.best ? bonus : 0, best: r.best }))
          .sort((a, b) => a.place - b.place),
        bets,
        // Klartext-Erklärung für TV und Handys: wer lag am besten, welche Wetten gewonnen/verloren
        summary: [
          winners.length
            ? `Beste Schätzung: ${winners.map(w => `${nm(c, w)} (${guesses[w].toLocaleString('de-DE')} ${t.unit})`).join(' und ')} – Lösung: ${t.answer.toLocaleString('de-DE')} ${t.unit}.${bonus ? ` Bonus für die beste Schätzung: +${bonus} Punkte.` : ''}`
            : 'Es gab keine gültige Schätzung.',
          ...bets.map(b => `${nm(c, b.pid)} setzte ${b.amount} auf ${nm(c, b.target)} → ${b.won ? `gewonnen (+${b.delta})` : `verloren (${b.delta})`}`),
          ...(bets.length ? [] : ['Niemand hat gewettet.']),
        ],
      },
    };
  },
  view(c, a) {
    const t = c.task as EstimateTask;
    const st = c.round.stage;
    const base: any = { prompt: t.prompt, unit: t.unit, bets: betsOf(c), bonus: bonusOf(c), ...(c.rules?.allIn ? { allIn: true, points: t.points, canBet: c.players.some(p => allInMax(c, p.id) > 0), ...(capOf(c) < 100 ? { cap: capOf(c) } : {}) } : {}) };
    // Wie viele haben schon geschätzt / gewettet (ohne Inhalte)
    base.guessedCount = c.players.filter(p => c.round.pm[p.id]?.guess !== undefined).length;
    base.betCount = c.players.filter(p => !!c.round.pm[p.id]?.bet).length;
    base.total = c.players.length;
    if (st === 'look' || st === 'bet' || st === 'locked' || st === 'review' || st === 'reveal') {
      base.guesses = c.players.filter(p => c.round.pm[p.id]?.guess !== undefined).map(p => ({ pid: p.id, value: c.round.pm[p.id].guess }));
    }
    if (st === 'locked' || st === 'reveal') {
      base.bets_placed = c.players.filter(p => c.round.pm[p.id]?.bet?.amount > 0)
        .map(p => ({ pid: p.id, target: c.round.pm[p.id].bet.target, amount: c.round.pm[p.id].bet.amount }));
    }
    if (a.role === 'player' && a.pid) {
      base.mine = c.round.pm[a.pid] ?? {};
      base.balance = creditOf(c, a.pid);
      base.allowance = base.balance; base.maxBet = c.rules?.allIn ? allInMax(c, a.pid) : c.rules?.betsFixed ? Math.max(...betsOf(c)) : maxBetOf(base.balance); if (c.rules?.betsFixed && !c.rules.allIn) base.steps = betsOf(c);
    }
    if (a.role === 'host') base.solution = `${t.answer.toLocaleString('de-DE', { useGrouping: !/jahr/i.test(t.unit), maximumFractionDigits: 6 })} ${t.unit}`;
    return base;
  },
};

// =====================================================================
// GLITCH
// =====================================================================
export function glitchZones(t: GlitchTask, scenes: Record<string, Scene> = SCENES): GlitchZone[] {
  if (t.zones) return t.zones;
  const s = scenes[t.scene];
  return s ? diffZones(s) : [];
}
const glitch: ModeImpl = {
  maxPoints: t => (t as GlitchTask).points,
  begin(c) { c.setStage('view', (c.task as GlitchTask).viewSeconds); },
  advance(c) {
    if (c.round.stage === 'view') c.setStage('open', (c.task as GlitchTask).seconds);
    else c.setStage('locked', null);
  },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const x = Number(payload?.x), y = Number(payload?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1000 || y < 0 || y > 600) return err('invalid');
    const val = { x: Math.round(x), y: Math.round(y) };
    const cur = c.round.pm[pid];
    if (cur) return sameJson(cur, val) ? { ok: true, dup: true } : err('already_submitted');
    c.round.pm[pid] = val;
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid],
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]); },
  score(c) {
    const t = c.task as GlitchTask;
    const zones = glitchZones(t, c.scenes);
    const rows = c.players.map(p => ({ pid: p.id, tap: c.round.pm[p.id] ?? null, ...scoreGlitch(c.round.pm[p.id], zones, t.points) }));
    return {
      entries: rows.filter(r => r.tap).map(r => ({ pid: r.pid, delta: r.points, label: r.hit ? 'Treffer' : 'Daneben' })),
      reveal: { zones, scene: t.scene, explain: t.explain, rows },
    };
  },
  view(c, a) {
    const t = c.task as GlitchTask;
    const st = c.round.stage;
    const sc = c.scenes[t.scene];
    const variant = st === 'view' ? 'a' : 'b';
    // Es werden nur die sichtbaren Elemente der aktuellen Variante ausgeliefert – nie die Liste der Änderungen.
    const sceneData = sc ? { id: sc.id, title: sc.title, bg: sc.bg, items: variantItems(sc, variant) } : null;
    const base: any = { scene: t.scene, sceneData, prompt: st === 'view' ? t.viewPrompt : t.prompt, variant };
    if (a.role === 'player') {
      // Während der Betrachtungsphase sehen Handys das Bild nicht (nur der TV).
      if (st === 'view') { base.scene = null; base.sceneData = null; }
      if (a.pid) base.mine = c.round.pm[a.pid] ?? null;
    }
    // TV: Die veränderte Szene erscheint erst zur Auflösung – während der Suche zeigt der TV nur Countdown und Abgabestatus.
    if (a.role === 'tv' && st !== 'view' && st !== 'reveal') { base.scene = null; base.sceneData = null; base.searching = true; }
    if ((st === 'locked' || st === 'review' || st === 'reveal') && !(a.role === 'tv' && st !== 'reveal')) {
      base.taps = c.players.filter(p => c.round.pm[p.id]).map(p => ({ pid: p.id, ...c.round.pm[p.id] }));
    }
    if (a.role === 'host') { base.zones = glitchZones(t, c.scenes); base.solution = t.explain; }
    return base;
  },
};

// =====================================================================
// CODEBREAK
// =====================================================================
export const MAX_ATTEMPTS = 3;
const code: ModeImpl = {
  maxPoints: t => (t as CodeTask).points,
  begin(c) { c.setStage('open', (c.task as CodeTask).seconds); },
  advance(c) { c.setStage('locked', null); },
  submit(c, pid, payload) {
    const t = c.task as CodeTask;
    if (c.round.stage !== 'open') return err('closed');
    const answer = String(payload?.answer ?? '').trim().slice(0, 80);
    if (!answer) return err('invalid');
    const pm = (c.round.pm[pid] ??= { hints: 0, attempts: 0, solved: false, wrong: [] as string[] });
    if (pm.solved) return { ok: true, dup: true };
    if (pm.wrong.includes(answer)) return { ok: true, dup: true, info: { correct: false, left: MAX_ATTEMPTS - pm.attempts } };
    if (pm.attempts >= MAX_ATTEMPTS) return err('no_attempts_left');
    if (codeMatches(answer, t.answers)) { pm.solved = true; pm.answer = answer; return { ok: true, info: { correct: true } }; }
    pm.attempts++; pm.wrong.push(answer);
    return { ok: true, info: { correct: false, left: MAX_ATTEMPTS - pm.attempts } };
  },
  hint(c, pid) {
    const t = c.task as CodeTask;
    if (c.round.stage !== 'open') return err('closed');
    const pm = (c.round.pm[pid] ??= { hints: 0, attempts: 0, solved: false, wrong: [] as string[] });
    if (pm.solved) return err('already_solved');
    if (pm.hints >= Math.min(3, t.hints.length)) return err('no_more_hints');
    pm.hints++;
    return { ok: true, info: { hints: pm.hints } };
  },
  answered: (c, pid) => !!c.round.pm[pid]?.solved || (c.round.pm[pid]?.attempts ?? 0) >= MAX_ATTEMPTS,
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => code.answered(c, p.id)); },
  score(c) {
    const t = c.task as CodeTask;
    const rows = c.players.map(p => {
      const pm = c.round.pm[p.id];
      return { pid: p.id, solved: !!pm?.solved, hints: pm?.hints ?? 0, attempts: pm?.attempts ?? 0, points: scoreCode(!!pm?.solved, pm?.hints ?? 0, t.points) };
    });
    return {
      entries: rows.filter(r => r.solved).map(r => ({ pid: r.pid, delta: r.points, label: r.hints ? `Gelöst mit ${r.hints} Hinweis${r.hints > 1 ? 'en' : ''}` : 'Gelöst ohne Hinweis' })),
      reveal: { answer: t.answers[0], explain: t.explain, rows, maxHints: Math.min(3, t.hints.length) },
    };
  },
  view(c, a) {
    const t = c.task as CodeTask;
    const base: any = { prompt: t.prompt, display: t.display ?? null, input: t.input, hintCount: Math.min(3, t.hints.length), maxAttempts: MAX_ATTEMPTS };
    if (a.role === 'player' && a.pid) {
      const pm = c.round.pm[a.pid] ?? { hints: 0, attempts: 0, solved: false };
      base.mine = { hints: pm.hints, attempts: pm.attempts, solved: pm.solved, hintTexts: t.hints.slice(0, pm.hints) };
    }
    if (a.role === 'host') base.solution = t.answers[0];
    return base;
  },
};

// =====================================================================
// UNIQUE (EINZIGARTIG)
// =====================================================================
function uniqueGroups(c: Ctx) {
  const t = c.task as UniqueTask;
  const answers: Record<string, string> = {};
  for (const p of c.players) if (c.round.pm[p.id]?.answer) answers[p.id] = c.round.pm[p.id].answer;
  return groupUnique(answers, t.valid, c.round.m?.overrides ?? {}, !!t.closed);
}
const uniquePts = (c: Ctx) => (c.rules?.uniquePoints ? c.rules.uniquePoints : (c.task as UniqueTask).pointsUnique);
const unique: ModeImpl = {
  maxPoints: t => (t as UniqueTask).pointsUnique,
  confirm: true,
  begin(c) { c.round.m = { overrides: {} }; c.setStage('open', (c.task as UniqueTask).seconds); },
  advance(c) {
    if (c.round.stage === 'open') c.setStage('review', null);
    else c.setStage('locked', null);
  },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const answer = String(payload?.answer ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!answer) return err('invalid');
    const cur = c.round.pm[pid];
    if (cur) return cur.answer === answer ? { ok: true, dup: true } : err('already_submitted');
    c.round.pm[pid] = { answer };
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid]?.answer,
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]?.answer); },
  // Keine endgültige Punktevergabe, solange unbekannte Antworten nicht vom Showmaster geprüft sind
  blockReveal(c) { return uniqueGroups(c).some(g => g.state === 'unknown'); },
  score(c) {
    const t = c.task as UniqueTask;
    const groups = uniqueGroups(c);
    const res = scoreUnique(groups, uniquePts(c), t.pointsShared);
    const entries: Draft[] = Object.entries(res).map(([pid, r]) => ({
      pid, delta: r.points,
      label: r.kind === 'unique' ? 'Einzigartig!' : r.kind === 'shared' ? 'Mehrfach genannt · 0 Punkte' : 'Ungültige Antwort',
    }));
    return { entries, reveal: { explain: t.explain, groups, results: res, pointsUnique: uniquePts(c), pointsShared: 0, validNames: t.valid.map(v => v.name) } };
  },
  view(c, a) {
    const t = c.task as UniqueTask;
    const st = c.round.stage;
    const base: any = { prompt: t.prompt, placeholder: t.placeholder, pointsUnique: uniquePts(c), pointsShared: 0 };
    if (st === 'reveal' || a.role === 'host' && st !== 'open') base.groups = uniqueGroups(c);
    if (a.role === 'player' && a.pid) base.mine = c.round.pm[a.pid] ?? null;
    if (a.role === 'host') {
      base.validNames = t.valid.map(v => v.name);
      base.closed = !!t.closed;
      // Der Showmaster sieht jede eingehende Antwort sofort (nur in seiner privaten Ansicht), inkl. automatischer Einordnung
      if (st === 'open') base.live = uniqueGroups(c).flatMap(g => g.members.map(pid => ({ pid, answer: g.raw[pid], state: g.state, label: g.label, auto: !!g.auto?.includes(pid), autoInvalid: !!g.autoInvalid })));
    }
    return base;
  },
};

// =====================================================================
// MATCHMAKER
// =====================================================================
const blankPairs = () => new Array(MATCH_PAIRS).fill(-1) as number[];
/** key[rechter Anzeigeplatz] = Anzeigeplatz des passenden linken Begriffs. Räume früherer Versionen kennen nur t.order. */
const matchKey = (m: { L: number[]; R: number[] }) => m.R.map(i => m.L.indexOf(i));
export const matchMix = (c: { round: RoundState; task: TaskDef }): { L: number[]; R: number[] } => c.round.m?.L ? c.round.m : { L: Array.from({ length: MATCH_PAIRS }, (_, i) => i), R: (c.task as MatchTask).order };
const match: ModeImpl = {
  maxPoints: (_, r) => (r?.matchPoints ?? MATCH_PAIRS * MATCH_PAIR_POINTS) + (r?.matchBonus?.[0] ?? 100),
  begin(c) {
    // Beide Spalten unabhängig gemischt; höchstens ein Paar liegt zufällig auf gleicher Höhe
    c.round.m = mixFresh(c, () => ({ L: mixed(MATCH_PAIRS), R: mixed(MATCH_PAIRS) }), x => matchKey(x).join(), x => { const k = matchKey(x); return k.filter((v, i) => v === i).length <= 1 && k.some((v, i) => v !== MATCH_PAIRS - 1 - i); }); c.setStage('open', (c.task as MatchTask).seconds); },
  advance(c) { c.setStage('locked', null); },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const pairs = payload?.pairs;
    if (!validMatching(pairs)) return err('invalid');
    const fin = payload?.final === true;
    const pm = (c.round.pm[pid] ??= { pairs: blankPairs(), final: false });
    if (pm.final) return fin && sameJson(pm.pairs, pairs) ? { ok: true, dup: true } : err('already_submitted');
    if (!fin && sameJson(pm.pairs, pairs)) return { ok: true, dup: true };
    pm.pairs = pairs.slice();
    if (fin) { pm.final = true; pm.ms = elapsed(c); }
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid]?.final,
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]?.final); },
  score(c) {
    const t = c.task as MatchTask, mx = matchMix(c), key = matchKey(mx), full = (c.round.stageSeconds ?? t.seconds) * 1000;
    const all = c.players.flatMap(p => { const pm = c.round.pm[p.id]; return scoreMatch(pm?.pairs, key).correct === MATCH_PAIRS ? [{ pid: p.id, ms: pm.ms ?? full }] : []; }), fast = c.rules?.matchBonus ? placeBonus(all, c.rules.matchBonus) : speedBonus(all, c.players.length);
    const rows = c.players.map(p => {
      const pm = c.round.pm[p.id];
      const r = scoreMatch(pm?.pairs, key, c.rules?.matchPoints);
      return { pid: p.id, submitted: !!pm && pm.pairs.some((x: number) => x >= 0), final: !!pm?.final, pairs: (pm?.pairs ?? blankPairs()) as number[], marks: r.rows, correct: r.correct, ms: pm?.ms ?? null, bonus: fast[p.id]?.bonus ?? 0, speed: fast[p.id]?.place ?? null, points: r.points + (fast[p.id]?.bonus ?? 0) };
    });
    return {
      entries: rows.filter(r => r.submitted).map(r => ({ pid: r.pid, delta: r.points, label: `${r.correct} von ${MATCH_PAIRS} Paaren richtig` })),
      reveal: { media: t.pairs.some(p => p.leftImg || p.rightImg) ? mediaToken(c.room, c.round) : undefined, pairs: mx.L.map(i => t.pairs[i]).map(p => ({ left: p.left, right: p.right, ...(p.leftImg ? { li: true } : {}), ...(p.rightImg ? { ri: true } : {}) })), order: key, right: mx.R.map(i => t.pairs[i].right), explain: t.explain, rows, pointsPerPair: MATCH_PAIR_POINTS },
    };
  },
  view(c, a) {
    const t = c.task as MatchTask, { L, R } = matchMix(c);
    // Beide Spalten gehen nur gemischt hinaus; die Zuordnung bleibt auf dem Server.
    const base: any = { prompt: t.prompt, media: t.pairs.some(p => p.leftImg || p.rightImg) ? mediaToken(c.room, c.round) : undefined, leftImg: L.map(i => !!t.pairs[i].leftImg), rightImg: R.map(i => !!t.pairs[i].rightImg), left: L.map(i => t.pairs[i].left), right: R.map(i => t.pairs[i].right), n: MATCH_PAIRS, pointsPerPair: MATCH_PAIR_POINTS };
    if (a.role === 'player' && a.pid) { const pm = c.round.pm[a.pid]; base.mine = { pairs: pm?.pairs ?? blankPairs(), final: !!pm?.final }; }
    if (a.role === 'host') base.solution = t.pairs.map(p => `${p.left || 'Bild'} = ${p.right || 'Bild'}`);
    return base;
  },
};

// =====================================================================
// DIE VERBINDUNG
// =====================================================================
/** Verbindliche Hinweisstufe zum Zeitpunkt c.now (berücksichtigt, dass der Tick wenige Millisekunden hinterherhinken kann). null = Abgabefenster geschlossen. */
function linkLevel(c: Ctx): number | null {
  const t = c.task as LinkTask; const r = c.round;
  let lvl = (r.m?.level as number) ?? 0;
  if (r.deadline !== null && r.pausedLeft === null && c.now >= r.deadline) lvl += 1 + Math.floor((c.now - r.deadline) / (clueSecs(t) * 1000));
  return lvl > 3 ? null : lvl;
}
function linkGroups(c: Ctx) {
  const t = c.task as LinkTask;
  const ov: Record<string, any> = c.round.m?.overrides ?? {};
  const groups = new Map<string, { key: string; label: string; state: 'valid' | 'unknown' | 'invalid'; members: string[]; raw: Record<string, string> }>();
  for (const p of c.players) {
    const raw = c.round.pm[p.id]?.answer as string | undefined; if (!raw) continue;
    const n = normText(raw); if (!n) continue;
    const v = linkMatch(raw, t.answer, t.accept);
    let key: string, label: string, state: 'valid' | 'unknown' | 'invalid';
    if (v === 'exact') { key = 'v:' + normText(t.answer); label = t.answer; state = 'valid'; }
    else {
      key = 'u:' + n; label = raw.trim(); state = v === 'close' ? 'unknown' : 'invalid';
      const o = ov[key];
      if (o === 'valid' || (o && typeof o === 'object')) state = 'valid'; else if (o === 'invalid') state = 'invalid';
    }
    const g = groups.get(key) ?? { key, label, state, members: [], raw: {} };
    g.members.push(p.id); g.raw[p.id] = raw; groups.set(key, g);
  }
  return [...groups.values()];
}
const link: ModeImpl = {
  maxPoints: () => LINK_POINTS[0],
  steps: c => ({ n: Math.min(4, (c.round.m?.level ?? 3) + 1), of: 4 }),
  begin(c) { c.round.m = { level: 0, overrides: {} }; c.setStage('open', clueSecs(c.task as LinkTask)); },
  advance(c) {
    const t = c.task as LinkTask;
    const lvl = (c.round.m.level as number) ?? 0;
    if (c.round.stage === 'open' && lvl < 3) { c.round.m.level = lvl + 1; c.setStage('open', clueSecs(t)); return; }
    // letzter Hinweis abgelaufen: nur wenn Antworten nicht eindeutig sind, braucht der Host eine Prüfung
    const needs = linkGroups(c).some(g => g.state === 'unknown' || (g.state === 'invalid' && g.key.startsWith('u:')));
    c.setStage(needs ? 'review' : 'locked', null);
  },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const lvl = linkLevel(c);
    if (lvl === null) return err('closed');
    const answer = String(payload?.answer ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!normText(answer)) return err('invalid');
    const cur = c.round.pm[pid];
    if (cur) return cur.answer === answer ? { ok: true, dup: true } : err('already_submitted');   // genau eine endgültige Antwort
    c.round.pm[pid] = { answer, level: lvl, at: c.now };
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid]?.answer,
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]?.answer); },
  blockReveal(c) { return linkGroups(c).some(g => g.state === 'unknown'); },
  score(c) {
    const t = c.task as LinkTask;
    const groups = linkGroups(c);
    const rows = c.players.map(p => {
      const pm = c.round.pm[p.id];
      const g = groups.find(x => x.members.includes(p.id));
      const correct = g?.state === 'valid';
      return { pid: p.id, answer: pm?.answer ?? null, level: pm ? (pm.level as number) : null, correct, points: correct ? LINK_POINTS[pm.level] : 0 };
    });
    return {
      entries: rows.filter(r => r.answer).map(r => ({ pid: r.pid, delta: r.points, label: r.correct ? `Richtig nach Hinweis ${r.level! + 1}` : 'Falsch' })),
      reveal: { answer: t.answer, clues: t.clues, explain: t.explain, rows, points: LINK_POINTS, ...(t.image ? { media: mediaToken(c.room, c.round) } : {}) },
    };
  },
  view(c, a) {
    const t = c.task as LinkTask; const st = c.round.stage;
    const shown = st === 'open' ? (c.round.m?.level ?? 0) + 1 : 4;
    const base: any = { prompt: t.prompt, clues: t.clues.slice(0, shown), level: shown - 1, total: 4, points: LINK_POINTS, clueSeconds: clueSecs(t), answeredCount: c.players.filter(p => !!c.round.pm[p.id]?.answer).length, playerCount: c.players.length };
    if (a.role === 'player' && a.pid) base.mine = c.round.pm[a.pid] ? { answer: c.round.pm[a.pid].answer, level: c.round.pm[a.pid].level } : null;
    // Antworten bleiben bis zur Auflösung verborgen – nur der Showmaster sieht sie zur Prüfung
    if ((st === 'review' || st === 'locked') && a.role === 'host') base.groups = linkGroups(c);
    if (a.role === 'host') { base.solution = t.answer; base.also = t.accept; base.validNames = [t.answer]; }
    return base;
  },
};

// =====================================================================
// KONSENS (nur Finale): geheime Wahl eines Mitspielers, Punkte für die Wahl mit den meisten Stimmen
// =====================================================================
export const HOST_CANDIDATE = 'host:candidate';
/** Showmaster als Antwort: je Frage eingetragen oder für den ganzen Abend. */
const candOf = (c: Ctx): string | undefined => (c.task as VoteTask).candidate || c.rules?.hostName || undefined;
/** Adresse seines Bildes (das Bild selbst liegt nur im Spieleabend auf dem Laptop). */
const candPhoto = (c: Ctx): string | undefined => (c.rules?.hostPhoto ? `/api/photo/${c.room.code}/host?v=${c.rules.hostPhoto.length}` : undefined);
const validTarget = (c: Ctx, tg: string) => c.players.some(x => x.id === tg) || (tg === HOST_CANDIDATE && !!candOf(c));
const voteVotes = (c: Ctx) => {
  const counts: Record<string, string[]> = {};
  for (const p of c.players) { const tg = c.round.pm[p.id]?.target; if (tg && validTarget(c, tg)) (counts[tg] ??= []).push(p.id); }
  return counts;
};
const vote: ModeImpl = {
  facts: c => ({ points: (c.task as VoteTask).points, host: candOf(c) ?? null, clear: !!c.rules?.voteClear }),
  maxPoints: t => (t as VoteTask).points,
  begin(c) { c.setStage('open', (c.task as VoteTask).seconds); },
  advance(c) { c.setStage('locked', null); },
  submit(c, pid, payload) {
    if (c.round.stage !== 'open') return err('closed');
    const target = String(payload?.target ?? '');
    if (!validTarget(c, target)) return err('invalid_target');
    const cur = c.round.pm[pid];
    if (cur) return cur.target === target ? { ok: true, dup: true } : err('already_submitted');
    c.round.pm[pid] = { target };
    return OK;
  },
  answered: (c, pid) => !!c.round.pm[pid]?.target,
  complete(c) { return c.round.stage === 'open' && c.players.length > 0 && c.players.every(p => !!c.round.pm[p.id]?.target); },
  score(c) {
    const t = c.task as VoteTask;
    const counts = voteVotes(c);
    const max = Math.max(0, ...Object.values(counts).map(v => v.length));
    // Konsens nur ab zwei Stimmen; bei Gleichstand zählen alle Spitzenwahlen (jede hat dann mindestens zwei Stimmen). Einzelstimmen für alle = 0 Punkte.
    const top = max >= 2 ? Object.entries(counts).filter(([, v]) => v.length === max).map(([k]) => k) : [], tie = !!c.rules?.voteClear && top.length > 1, winners = tie ? [] : top;
    const rows = c.players.map(p => { const tg = c.round.pm[p.id]?.target ?? null; const ok = !!tg && winners.includes(tg); return { pid: p.id, target: tg, correct: ok, points: ok ? t.points : 0 }; });
    const cn = candOf(c), cand = cn ? [{ pid: HOST_CANDIDATE, name: cn, host: true }] : [];
    return {
      entries: rows.filter(r => r.target).map(r => ({ pid: r.pid, delta: r.points, label: r.correct ? `Konsens: ${r.target === HOST_CANDIDATE ? cn : nm(c, r.target!)}` : 'kein Konsens' })),
      reveal: { prompt: t.prompt, explain: t.explain, points: t.points, winners, max, noConsensus: winners.length === 0, ...(tie ? { tie } : {}), candidate: cn ?? null, photo: candPhoto(c) ?? null,
        counts: [...c.players.map(p => ({ pid: p.id, votes: (counts[p.id] ?? []).length, voters: counts[p.id] ?? [] })), ...cand.map(x => ({ pid: x.pid, name: x.name, host: true, votes: (counts[x.pid] ?? []).length, voters: counts[x.pid] ?? [] }))].sort((a, b) => b.votes - a.votes), rows },
    };
  },
  view(c, a) {
    const t = c.task as VoteTask;
    const base: any = { prompt: t.prompt, points: t.points, answeredCount: c.players.filter(p => !!c.round.pm[p.id]?.target).length, playerCount: c.players.length, candidate: candOf(c) ? { id: HOST_CANDIDATE, name: candOf(c), photo: candPhoto(c) ?? null } : null };
    if (a.role === 'player' && a.pid) base.mine = c.round.pm[a.pid]?.target ?? null;
    return base;
  },
};

export const MODES: Record<TaskDef['mode'], ModeImpl> = { geo, rank, estimate, glitch, codebreak: code, unique, match, link: buzzable(link), vote, ...NEW_MODES, twist: buzzable(NEW_MODES.twist), ...NEW_MODES2, pixel: buzzable(NEW_MODES2.pixel), sound: buzzable(NEW_MODES2.sound), hilo, lineup };
export { rankPairs };
