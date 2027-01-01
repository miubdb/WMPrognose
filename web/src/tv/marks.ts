// Was über den Pulten steht: je Spieler die kürzeste sinnvolle Aussage. Wer nichts abgegeben hat, bekommt KEINEN Hinweis – der Platz bleibt leer.
import type { RoundView, View } from '../../../shared/types';

export interface Mark { text: string; sub?: string; tone: 'r' | 'w' | 'm' }
export const fmt = (v: number, unit = '') => (typeof v === 'number' ? v.toLocaleString('de-DE', { useGrouping: !(/jahr/i.test(unit) || (unit === '' && Number.isInteger(v) && v >= 1000 && v <= 2100)) }) : '');
const LET = (i: number) => String.fromCharCode(65 + i);

/** Ergebnis je Spieler – ausschließlich für Spieler, die wirklich im Raum sind. */
/** Sekunden bis zur richtigen Lösung und Tempo-Bonus (nur wenn alles stimmt). */
const tempo = (r: any, full: boolean) => (full && r.ms ? `${(r.ms / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s${r.bonus ? `, +${r.bonus} Tempo` : ''}` : undefined);
/** Karte wird gestaffelt aufgelöst (weitester Tipp zuerst): Wer ist noch nicht dran? Tipps kommen vom Server nach Entfernung sortiert, der beste zuerst. */
export const notYet = (round: RoundView): string[] => (round.mode === 'estimate' && round.reveal?.allIn && round.show ? (round.show.n < round.show.of ? Object.keys(round.reveal.before ?? {}) : []) : round.mode === 'geo' && round.reveal && round.show ? round.reveal.guesses.slice(0, Math.max(0, round.show.of - round.show.n)).map((g: any) => g.pid) : []);
export function marksOf(view: View, round: RoundView): Record<string, Mark> {
  const out: Record<string, Mark> = {}, d = round.data ?? {}, rev = round.reveal, ids = new Set(view.players.map(p => p.id));
  const name = (id: string) => view.players.find(p => p.id === id)?.name ?? '';
  const set = (pid: string, text: string | null | undefined, tone: Mark['tone'], sub?: string) => { if (ids.has(pid) && text) out[pid] = { text, tone, ...(sub ? { sub } : {}) }; };
  const pts = (pid: string) => round.results?.[pid] ?? 0;
  if (!rev) {
    if (round.buzzer?.on) { for (const id of round.buzzer.tried) set(id, 'falsch', 'w'); return out; }
    if (round.mode === 'estimate' && round.stage !== 'open' && !d.allIn) for (const g of d.guesses ?? []) { const n = (d.bets_placed ?? []).filter((b: any) => b.target === g.pid && b.amount > 0).length; set(g.pid, fmt(g.value, d.unit), 'm', n ? `${n} ${n === 1 ? 'Einsatz' : 'Einsätze'}` : undefined); }
    if (round.mode === 'impostor' && round.stage !== 'open') for (const c of d.clues ?? []) set(c.pid, c.clue, 'm');
    if (round.mode === 'hilo' && d.variant === 'compare' && round.stage === 'bet') for (const [pid, g] of Object.entries(d.guesses ?? {})) set(pid, g === 'hi' ? 'höher' : 'niedriger', d.res?.right?.includes(pid) ? 'r' : 'w');
    if ((round.mode === 'lineup' || round.mode === 'hilo' && d.variant === 'place') && d.res) set(d.res.pid, d.res.ok ? 'richtig' : 'falsch', d.res.ok ? 'r' : 'w');
    return out;
  }
  const rows: any[] = rev.rows ?? [];
  switch (round.mode) {
    case 'geo': for (const g of rev.guesses) set(g.pid, `${fmt(g.km)} km`, 'm'); break;
    case 'rank': for (const r of rows) if (r.placed) set(r.pid, `${r.correct} von ${rev.scoring === 'exact' ? 5 : r.total}`, r.correct ? 'm' : 'w', tempo(r, rev.scoring === 'exact' && r.correct === 5)); break;
    case 'estimate': if (rev.allIn) break; for (const g of rev.guesses) set(g.pid, fmt(g.value, rev.unit), g.best ? 'r' : 'm'); for (const b of rev.bets) { const s = `${b.won ? '+' : '−'}${Math.abs(b.delta)} auf ${name(b.target)}`; if (out[b.pid]) out[b.pid].sub = s; else set(b.pid, s, b.won ? 'r' : 'w'); } break;
    case 'glitch': for (const r of rows) if (r.tap) set(r.pid, r.hit ? 'Treffer' : r.points ? 'knapp' : 'daneben', r.hit ? 'r' : r.points ? 'm' : 'w'); break;
    case 'codebreak': for (const r of rows) if (r.solved) set(r.pid, 'geknackt', 'r'); break;
    case 'match': for (const r of rows) if (r.submitted) set(r.pid, `${r.correct} von 6`, r.correct === 6 ? 'r' : r.correct ? 'm' : 'w', tempo(r, r.correct === 6)); break;
    case 'link': case 'twist': case 'pixel': case 'sound': for (const r of rows) set(r.pid, rev.buzzer ? (r.correct ? 'richtig' : r.buzzed ? 'falsch' : null) : r.answer, r.correct ? 'r' : 'w'); break;
    case 'vote': for (const r of rows) if (r.target) set(r.pid, ids.has(r.target) ? name(r.target) : rev.candidate, r.correct ? 'r' : 'w'); break;
    case 'bluff': for (const r of rows) { if (r.know) set(r.pid, `Wissen +${r.know}`, 'r', r.bluff ? `Bluff +${r.bluff}` : undefined); else if (r.bluff) set(r.pid, `Bluff +${r.bluff}`, 'm'); else if (r.pick) set(r.pid, 'reingefallen', 'w'); } break;
    case 'corridor': for (const r of rows) if (r.low !== null) set(r.pid, `${fmt(r.low, rev.unit)} – ${fmt(r.high, rev.unit)}`, r.hit ? 'r' : 'w'); break;
    case 'duel': for (const id of rev.duelists) set(id, `${rev.scores[id]} von 3`, rev.winner === id ? 'r' : 'm'); for (const p of rev.picks) if (p.pick) set(p.pid, name(p.pick), p.correct ? 'r' : 'w'); break;
    case 'arena': for (const r of rows) set(r.pid, `${r.survived} von 3`, r.survived === 3 ? 'r' : r.survived ? 'm' : 'w'); break;
    case 'timeline': for (const r of rows) if (r.slot !== null) set(r.pid, slotLabel(rev.anchors, r.slot), r.slot === rev.correct ? 'r' : r.points ? 'm' : 'w'); break;
    case 'impostor': for (const c of rev.clues) set(c.pid, c.clue, c.pid === rev.impostor ? 'w' : 'm', c.pid === rev.impostor ? 'Hochstapler' : undefined); break;
    case 'unique': for (const [pid, r] of Object.entries<any>(rev.results)) set(pid, rev.groups.find((g: any) => g.members.includes(pid))?.label, r.points > 0 ? 'r' : 'w', r.kind === 'shared' ? 'doppelt' : undefined); break;
    case 'lineup': for (const r of rows) if (r.n) set(r.pid, `${r.ok} von ${r.n}`, r.alive ? 'r' : r.ok ? 'm' : 'w', r.alive ? 'überlebt' : undefined); break;
    case 'hilo': for (const r of rows) if (r.n) set(r.pid, `${r.ok} von ${r.n}`, r.ok === r.n ? 'r' : r.ok ? 'm' : 'w'); break;
  }
  // Showmaster hat die Bewertung geändert: Ton an die gebuchten Punkte angleichen
  for (const r of [...rows, ...(rev.guesses ?? [])]) if (r.marked && out[r.pid]) out[r.pid].tone = pts(r.pid) > 0 ? 'r' : 'w';
  return out;
}
export const slotLabel = (A: { year: number }[], i: number) => (i === 0 ? `vor ${A[0].year}` : i === A.length ? `nach ${A[A.length - 1].year}` : `${A[i - 1].year}–${A[i].year}`);
