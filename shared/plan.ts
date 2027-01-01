// Schnellstart: stellt aus vorhandenen Fragen einen fertigen Spieleabend zusammen. Läuft vollständig lokal und nachvollziehbar (kein KI-Dienst).
import type { Mode, TaskDef } from './types';
import { taskSeconds } from './timing';
import { BUZZER_MODES } from './validate';

export interface PlanQuestion { id: string; mode: Mode; topic: string; task: TaskDef; archived?: boolean; problems?: string[] }
export interface PlanOpts { minutes: number; players: number; topics?: string[]; exclude?: Mode[]; practice?: boolean; seed?: number; pace?: Pace; /** kennt die Spielgruppe die Frage schon? Bekannte kommen zuletzt dran */ known?: (q: PlanQuestion) => boolean }
export interface PlanRound { mode: Mode; ids: string[]; final?: boolean; minutes: number }
export interface Plan { rounds: PlanRound[]; boards: number[]; minutes: number; notes: string[] }

export const PLAN_MODES: Mode[] = ['geo', 'match', 'rank', 'unique', 'glitch', 'estimate', 'link', 'bluff', 'corridor', 'twist', 'pixel', 'duel', 'arena', 'sound', 'timeline', 'panic', 'impostor', 'hilo', 'lineup'];
/** Ab wie vielen Spielern ein Spiel Spaß macht. */
export const MIN_PLAYERS: Partial<Record<Mode, number>> = { impostor: 3, bluff: 3, unique: 3, vote: 3 };
/** Fragen je Spiel: [wenige, normal, viele] – Spiele mit langen Aufgaben brauchen weniger. */
const COUNT: Partial<Record<Mode, [number, number, number]>> = { duel: [1, 2, 2], arena: [1, 2, 2], panic: [1, 2, 2], impostor: [1, 2, 2], hilo: [1, 2, 2], lineup: [1, 1, 2], bluff: [2, 3, 4], estimate: [2, 3, 4], rank: [2, 3, 5], match: [2, 3, 4] };
const FINALES: Mode[] = ['estimate', 'link', 'rank', 'geo', 'match'];
/** Ähnliche Spiele nicht direkt nacheinander. */
const KIND: Partial<Record<Mode, string>> = { geo: 'bild', glitch: 'bild', pixel: 'raten', sound: 'raten', link: 'raten', twist: 'raten', estimate: 'zahl', corridor: 'zahl', hilo: 'zahl', lineup: 'ordnen', timeline: 'zahl', rank: 'ordnen', match: 'ordnen', duel: 'quiz', arena: 'quiz', unique: 'reden', bluff: 'reden', impostor: 'reden', panic: 'reden' };

const norm = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
/** Inhaltlicher Fingerabdruck: dieselbe Frage kann mehrfach in der Bibliothek liegen (Kopien, leicht geänderte Fassungen). */
export function signature(t: TaskDef): string {
  const x = t as any, list = (a: unknown[]) => a.map(norm).sort().join('|');
  switch (t.mode) {
    case 'geo': return 'geo:' + norm(t.answer.label.split(',')[0]);
    case 'rank': return 'rank:' + list(t.items.map(i => i.text));
    case 'match': return 'match:' + list(t.pairs.map((p, i) => p.left || p.right || `bild${i}${(p.leftImg ?? '').length}`));
    case 'glitch': return 'glitch:' + t.scene;
    case 'link': case 'pixel': case 'sound': case 'twist': return t.mode + ':' + norm(x.answer);
    case 'impostor': return 'impostor:' + norm(t.word);
    case 'hilo': return 'hilo:' + list(t.items.map(i => i.name));
    case 'lineup': return 'lineup:' + list(t.items.map(i => i.name));
    case 'duel': case 'arena': return t.mode + ':' + list(t.questions.map(q => q.q));
    default: return t.mode + ':' + norm(x.prompt).replace(/kopie$/, '');
  }
}
/** Die vielen freien Themen der Bibliothek, zu wenigen Bereichen zusammengefasst. */
const GROUPS: [string, RegExp][] = [
  ['Fußball & Sport', /fu(ß|ss)ball|bundesliga|champions|verein|sport|tore\b/i], ['Film, Musik & Popkultur', /film|musik|pop|serie|märchen|gaming|promi/i], ['Orte & Geografie', /geogra|orte|länder|deutschland|bauwerk|reise|wiesn/i],
  ['Geschichte & Technik', /geschicht|technik|internet|erfind|marken|zeit/i], ['Spaß & Party', /gruppe|lügen|team|hochstapler|geräusch|bilder|beobacht|glitch|rätsel/i],
];
export const TOPIC_GROUPS = [...GROUPS.map(g => g[0]), 'Allgemeinwissen'];
export const topicGroup = (t: string) => GROUPS.find(g => g[1].test(t))?.[0] ?? 'Allgemeinwissen';
/** Vorrat je Spiel ohne unbrauchbare und doppelte Fragen; Probefragen getrennt. */
export function stock(qs: PlanQuestion[], topics: string[] = []) {
  const main = new Map<Mode, PlanQuestion[]>(), probe = new Map<Mode, PlanQuestion[]>(), seen = new Set<string>();
  for (const q of qs) {
    if (q.archived || q.problems?.length || (topics.length && !topics.includes(q.topic) && !topics.includes(topicGroup(q.topic)))) continue;
    const s = signature(q.task); if (seen.has(s)) continue; seen.add(s);
    const m = q.task.practice ? probe : main; m.set(q.mode, [...(m.get(q.mode) ?? []), q]);
  }
  return { main, probe };
}

function rng(seed: number) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function mix<T>(a: T[], r: () => number): T[] { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }

/** Rahmen eines echten Abends (Sekunden). Seit die Auflösung von selbst kommt, sobald alle abgegeben haben, geht es deutlich zügiger als mit vollen Timern. */
const LIVE = { lobby: 240, intro: 40, ceremony: 120, board: 22, game: 26, final: 40, between: 6 };
/** Gemessene Zeiten je Spiel (von Auflösung zu Auflösung) aus schon gespielten Abenden. */
/** #intro, #board, #ceremony: gemessener Rahmen der Show. */
export type Pace = Partial<Record<Mode | '#intro' | '#board' | '#ceremony', { n: number; secs: number }>>;
export interface Live { players?: number; pace?: Pace }
/** Fester Rahmen in Sekunden; gemessene Werte zählen umso mehr, je öfter gespielt wurde. */
const frame = (k: 'intro' | 'board' | 'ceremony', l: Live) => { const m = l.pace?.[`#${k}`]; return m?.n ? (LIVE[k] * 2 + m.secs * m.n) / (2 + m.n) : LIVE[k]; };
/** Erwartete Dauer einer Frage: niemand schöpft die Zeit ganz aus, mit mehr Spielern wartet man aber länger auf den letzten und die Auflösung dauert länger. */
export function taskSecs(q: { task: TaskDef }, l: Live = {}, buzzer = false): number {
  const t = q.task, s = taskSeconds(t), n = Math.max(2, Math.min(10, l.players ?? 4)), turns = t.mode === 'lineup' || t.mode === 'hilo' || t.mode === 'link';
  let play = s.play * (turns ? 1 : 0.68 + n * 0.02); if ((t.answerBy ? t.answerBy === 'buzzer' : buzzer) && BUZZER_MODES.includes(t.mode)) play = play * 0.65 + 10;
  const est = play + s.reveal * 0.5 + (n - 4) * 1.2 + LIVE.between, real = t.practice || turns ? undefined : l.pace?.[t.mode];
  return real?.n ? (est * 4 + real.secs * real.n) / (4 + real.n) : est;
}
export const roundSecs = (qs: { task: TaskDef }[], final = false, buzzer = false, l: Live = {}) => (final ? LIVE.final + qs.length * 10 : LIVE.game) + qs.reduce((a, q) => a + taskSecs(q, l, buzzer), 0);
/** Ehrliche Spanne statt Scheingenauigkeit, auf fünf Minuten gerundet. */
export const span = (minutes: number): [number, number] => { const lo = Math.max(5, Math.floor(minutes * 0.85 / 5) * 5); return [lo, Math.max(lo + 5, Math.ceil(minutes * 1.25 / 5) * 5)]; };
export const spanText = (minutes: number) => span(minutes).join(' bis ');
/** Zwischenstand nach jedem zweiten Spiel und immer vor dem Finale. */
export const boardsFor = (games: number) => Array.from({ length: games }, (_, i) => i + 1).filter(i => i === games || (i % 2 === 0 && games - i > 1));

/** Erwartete Dauer eines Abends in Minuten. */
export const eveningMinutes = (rounds: { qs: { task: TaskDef }[]; final?: boolean; buzzer?: boolean }[], boards: number, l: Live = {}) => Math.round((LIVE.lobby + frame('intro', l) + frame('ceremony', l) + boards * frame('board', l) + rounds.reduce((a, r) => a + roundSecs(r.qs, r.final, r.buzzer, l), 0)) / 60);
/** Übliche Fragenzahl beim Hinzufügen eines Spiels. */
export const usualCount = (m: Mode) => (m === 'vote' ? 5 : (COUNT[m] ?? [2, 4, 5])[1]);

export function planEvening(all: PlanQuestion[], o: PlanOpts, nameOf: (m: Mode) => string = m => m): Plan {
  const live: Live = { players: o.players, pace: o.pace }, r = rng(o.seed ?? 1), { main, probe } = stock(o.known ? mix(all, r).sort((a, b) => Number(o.known!(a)) - Number(o.known!(b))) : mix(all, r), o.topics), ex = new Set(o.exclude ?? []), notes: string[] = [];
  const have = (m: Mode) => main.get(m)?.length ?? 0, fits = (m: Mode) => !ex.has(m) && o.players >= (MIN_PLAYERS[m] ?? 0);
  const small = PLAN_MODES.filter(m => !ex.has(m) && o.players < (MIN_PLAYERS[m] ?? 0)); if (small.length) notes.push(`${small.map(nameOf).join(', ')}: erst ab drei Spielern sinnvoll und deshalb nicht dabei.`);
  const need = (m: Mode) => COUNT[m]?.[0] ?? 2, usable = PLAN_MODES.filter(m => fits(m) && have(m) >= need(m));
  const missing = PLAN_MODES.filter(m => fits(m) && have(m) < need(m)); if (missing.length) notes.push(`Zu wenige ${o.topics?.length ? 'passende ' : ''}Fragen für: ${missing.map(nameOf).join(', ')}.`);

  const lvl = o.minutes <= 40 ? 0 : o.minutes <= 95 ? 1 : 2, count = (m: Mode, l = lvl) => Math.min(have(m), (COUNT[m] ?? [2, 4, 5])[l]);
  const finalMode: Mode | undefined = fits('vote') && have('vote') >= 3 ? 'vote' : FINALES.find(m => usable.includes(m) && usable.length > 1) ?? usable[0];
  if (!finalMode) return { rounds: [], boards: [], minutes: 0, notes: [...notes, 'Mit dieser Auswahl bleibt kein Spiel übrig. Nimm weitere Themen oder Spiele dazu.'] };
  const fin = main.get(finalMode)!.slice(0, finalMode === 'vote' ? (lvl ? 5 : 3) : count(finalMode));
  const budget = o.minutes * 60 - LIVE.lobby - frame('intro', live) - frame('ceremony', live) - roundSecs(fin, true, false, live);

  // Spiele nacheinander aufnehmen, solange die Zeit reicht; danach Restzeit mit zusätzlichen Fragen füllen.
  const games: { mode: Mode; qs: PlanQuestion[]; probe?: PlanQuestion }[] = []; let used = 0;
  const cost = (g: { qs: PlanQuestion[]; probe?: PlanQuestion }) => roundSecs(g.probe ? [g.probe, ...g.qs] : g.qs, false, false, live) + frame('board', live) * 0.6;
  for (const m of mix(usable.filter(x => x !== finalMode), r)) {
    const g = { mode: m, qs: main.get(m)!.slice(0, count(m)), probe: o.practice ? probe.get(m)?.[0] : undefined }; let c = cost(g);
    while (used + c > budget && g.qs.length > need(m)) { g.qs.pop(); c = cost(g); }
    if (used + c <= budget || !games.length) { games.push(g); used += c; }
  }
  for (const more of [0, 4]) for (let grew = true; grew;) { grew = false; for (const g of games) { const n = main.get(g.mode)![g.qs.length]; if (n && g.qs.length < count(g.mode, 2) + more && used + taskSecs(n, live) <= budget) { g.qs.push(n); used += taskSecs(n, live); grew = true; } } }
  for (let i = 1; i < games.length; i++) if (KIND[games[i].mode] === KIND[games[i - 1].mode]) { const j = games.findIndex((g, k) => k > i && KIND[g.mode] !== KIND[games[i - 1].mode]); if (j > 0) [games[i], games[j]] = [games[j], games[i]]; }

  const boards = games.map((_, i) => i + 1), min = (s: number) => Math.max(1, Math.round(s / 60));
  const rounds: PlanRound[] = [...games.map(g => { const q = g.probe ? [g.probe, ...g.qs] : g.qs; return { mode: g.mode, ids: q.map(x => x.id), minutes: min(roundSecs(q, false, false, live)) }; }), ...(games.length || finalMode ? [{ mode: finalMode, ids: fin.map(q => q.id), final: true, minutes: min(roundSecs(fin, true, false, live)) }] : [])];
  const total = LIVE.lobby + frame('intro', live) + frame('ceremony', live) + boards.length * frame('board', live) + games.reduce((a, g) => a + roundSecs(g.probe ? [g.probe, ...g.qs] : g.qs, false, false, live), 0) + roundSecs(fin, true, false, live);
  if (!games.length) notes.push('Außer dem Finale passt kein weiteres Spiel. Nimm weitere Themen oder Spiele dazu.');
  else if (min(total) < o.minutes - 12) notes.push(`Die Fragen reichen für etwa ${min(total)} statt ${o.minutes} Minuten. Mit mehr Themen, mehr Spielen oder eigenen Fragen wird der Abend länger.`);
  return { rounds, boards, minutes: min(total), notes };
}
