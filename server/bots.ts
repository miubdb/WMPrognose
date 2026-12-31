// Testmodus: virtuelle Mitspieler. Sie sehen genau das, was ein Handy sähe, und antworten nach kurzer Bedenkzeit – mal richtig, mal falsch.
import type { Action, TaskDef, View } from '../shared/types';
import type { Engine } from './engine';
import type { PlayerRec, Room } from './model';
import { validSlots } from './hilo';
import { rankPlaces } from './lineup';

export const BOT_NAMES = ['Anna (Test)', 'Ben (Test)', 'Cem (Test)', 'Dana (Test)', 'Emil (Test)', 'Fine (Test)', 'Gino (Test)', 'Hanna (Test)'];
const any = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const near = (v: number, f: number) => Math.round((v + (Math.random() - 0.5) * 2 * f * Math.max(1, Math.abs(v))) * 100) / 100;

/** Nächste Aktion eines Bots – oder null, wenn er gerade nichts zu tun hat. */
export function botAction(v: View, t: TaskDef | null, pid: string, m?: any): Action | null {
  if (v.room.phase === 'wall') return v.isPicker ? (o => (o.length ? { k: 'pick', tileId: (any(o) as any).id } as Action : null))(v.wall!.tiles.filter(x => x.status === 'open' && !x.blocked)) : null;
  const r = v.round; if (!r || !t || v.room.showPaused || r.pausedLeft !== null && !r.buzzer?.active) return null;
  const d = r.data ?? {}, good = Math.random() < 0.6, say = (payload: any): Action => ({ k: 'submit', payload });
  if (r.buzzer?.on) return r.buzzer.state === 'ready' && r.buzzer.open ? say({ buzz: true, at: v.now, u: 5, gen: r.buzzer.gen }) : null;
  if (!['open', 'bet'].includes(r.stage)) return null;
  switch (t.mode) {
    case 'geo': return say({ lat: Math.max(-80, Math.min(80, t.answer.lat + (Math.random() - 0.5) * (good ? 4 : 40))), lon: Math.max(-175, Math.min(175, t.answer.lon + (Math.random() - 0.5) * (good ? 4 : 60))) });
    case 'rank': { if (d.variant === 'sort') return say({ order: good ? [0, 1, 2, 3, 4] : d.pool.map((x: any) => x.idx) }); const free = [0, 1, 2, 3, 4].filter(s => !d.mine?.[s]); return say({ step: d.step, slot: any(free) }); }
    case 'estimate': return r.stage === 'open' ? say({ value: Math.max(0, near(t.answer, good ? 0.15 : 0.8)) }) : (g => (d.maxBet > 0 && g.length ? say({ amount: Math.floor(d.maxBet / 2), target: any(g) }) : say({ amount: 0, target: null })))((d.guesses ?? []).map((x: any) => x.pid));
    case 'glitch': return say({ x: Math.round(100 + Math.random() * 800), y: Math.round(60 + Math.random() * 480) });
    case 'unique': return say({ answer: good ? any(t.valid).name : 'Phantasiewort' });
    case 'match': { const L: number[] = m?.L ?? [0, 1, 2, 3, 4, 5], R: number[] = m?.R ?? t.order, p = L.map(i => R.indexOf(i)); if (!good) [p[0], p[1]] = [p[1], p[0]]; return say({ pairs: p, final: true }); }
    case 'link': case 'twist': case 'pixel': case 'sound': return say({ answer: good ? t.answer : 'Keine Ahnung' });
    case 'vote': return say({ target: any(v.players).id });
    case 'corridor': return say({ low: Math.round(t.answer * (good ? 0.8 : 1.3)), high: Math.round(t.answer * 1.6) });
    case 'duel': return r.stage === 'open' ? (d.duelists.includes(pid) ? null : say({ winner: any(d.duelists) })) : d.duelists.includes(pid) ? say({ answer: good ? t.questions[d.q]?.correct ?? 0 : any([0, 1, 2, 3]) }) : null;
    case 'arena': return r.stage === 'open' ? say({ answer: good ? t.questions[d.q]?.correct ?? 0 : any([0, 1, 2, 3]) }) : null;
    case 'timeline': { const c = t.anchors.filter(a => a.year < t.answerYear).length; return say({ slot: good ? c : any([0, 1, 2, 3, 4]) }); }
    case 'panic': return d.defuser === pid ? say({ code: good ? t.code : String(100 + Math.floor(Math.random() * 900)) }) : null;
    case 'impostor': return r.stage === 'open' ? say({ clue: any(['Praktisch', 'Kennt jeder', 'Eher klein', 'Oft benutzt', 'Laut', 'Alt']) }) : say({ vote: any(v.players.filter(p => p.id !== pid)).id });
    case 'bluff': return r.stage === 'open' ? say({ lie: any(['Eine Zitrone', 'Der Bürgermeister', 'Zwölf Ziegen', 'Ein Regenschirm', 'Kalter Kaffee', 'Die Schwiegermutter']) + (Math.random() < 0.5 ? ' aus Bayern' : '') }) : (o => (o.length ? say({ option: (any(o) as any).id }) : null))((d.options ?? []).filter((o: any) => !o.own && !o.mine));
    case 'hilo': { if (r.stage !== 'open') return null; const val = t.items[d.k]?.value; if (t.variant === 'compare') return say({ guess: (val >= t.items[d.k - 1].value) === good ? 'hi' : 'lo', k: d.k }); return d.turn === pid ? say({ slot: good ? validSlots(d.line.map((x: any) => x.value), val)[0] : any([0, d.line.length]), k: d.k }) : null; }
    case 'lineup': {
      if (r.stage !== 'open' || d.turn !== pid || d.slot !== null) return null;
      if (d.pick === null) return say({ card: any(d.pool as any[]).i, k: d.k });
      const free = t.items.map((_, i) => i).filter(i => !d.at?.[i]), ok = d.place === 'exact' ? rankPlaces(t, d.pick).filter(i => free.includes(i)) : validSlots(d.line.map((x: any) => x.value), t.items[d.pick].value);
      return say({ card: d.pick, slot: good ? any(ok) : d.place === 'exact' ? any(free) : any([0, d.line.length]), k: d.k });
    }
    default: return null;
  }
}
/** Wartezeiten je Bot und Situation: erst nach dieser Zeit handelt er. */
const due = new WeakMap<Room, Map<string, { key: string; at: number }>>();
export function botTick(eng: Engine, room: Room, now: number): boolean {
  if (!room.test || room.showPaused || (room.phase !== 'round' && room.phase !== 'wall')) return false;
  const m = due.get(room) ?? new Map<string, { key: string; at: number }>(); due.set(room, m); let changed = false;
  for (const p of eng.active(room) as PlayerRec[]) {
    if (!p.bot) continue;
    const r = room.round, z = r?.m ?? {}, key = [room.phase, room.planIdx, r?.taskIndex, r?.attempt, r?.stage, z.bz?.gen, z.bz?.active, z.k, z.pick, z.q, z.step, z.attempts].join('|'), w = m.get(p.id);
    if (!w || w.key !== key) { m.set(p.id, { key, at: now + 1500 + Math.random() * 4500 }); continue; }
    if (now < w.at) continue; w.at = now + 5000;                               // klappt eine Eingabe nicht, später noch einmal
    if (room.phase === 'round' && !z.bz && eng.curTask(room)?.mode !== 'panic' && eng.hasAnswered(room, p.id, now)) continue;
    const a = botAction(eng.buildView(room, { role: 'player', pid: p.id }, now), eng.curTask(room), p.id, r?.m);
    if (a && eng.act(room, { role: 'player', pid: p.id }, '', a, now).ok) changed = true;
  }
  return changed;
}
