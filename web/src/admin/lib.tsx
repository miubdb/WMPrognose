// Gemeinsamer Datenbestand der Verwaltung: Spieleabende, Spielrunden, Fragen, Szenen.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Mode, ShowStep, TaskDef } from '../../../shared/types';
import { MODE_LABEL } from '../../../shared/validate';
import { eveningMinutes, type Pace } from '../../../shared/plan';
import { expandShowSteps } from '../../../shared/util';
import type { Scene } from '../../../shared/scenes';
import { adm } from './api';

export interface Q { id: string; mode: Mode; topic: string; archived: boolean; task: any; updated: number; created: number; problems: string[]; /** in Runden eingeplant */ usedIn: { id: string; title: string }[]; /** wirklich gespielt und aufgelöst, neueste zuerst */ plays: { group: string | null; name: string | null; at: number; who: string[]; people?: string[]; sure?: boolean; practice?: boolean }[]; /** in der gerade betrachteten Runde als Probe gesetzt */ probe?: boolean }
export interface Group { id: string; name: string; members: string[]; played: { n: number; last: number | null } }
export interface Person { id: string; name: string; aliases: string[]; evenings: number; last: number | null; known: number }
export interface Cat { id: string; title: string; topic: string; icon: string; color: string; kind: 'tile' | 'surprise' | 'final'; taskIds: string[]; blurb: string; disabled?: boolean; buzzer?: any; probes?: string[]; mode: Mode | null; updated: number; usedInPacks: { id: string; name: string }[] }
export interface Pack { id: string; name: string; description: string; show?: ShowStep[]; categoryIds: string[]; status: 'draft' | 'published' | 'archived'; currentVersion: number | null; versions: number; updated: number; rules: any; group?: string; /** Teilnehmer, falls abweichend von der Gruppe */ people?: string[]; template?: boolean }
export interface Lib { packs: Pack[]; cats: Cat[]; qs: Q[]; scenes: Scene[]; groups: Group[]; people: Person[]; pace: Pace; ready: boolean; online: boolean; catById: Map<string, Cat>; qById: Map<string, Q>; reload: () => Promise<Loaded>; topics: string[] }
interface Loaded { packs: Pack[]; cats: Cat[]; qs: Q[]; scenes: Scene[]; groups: Group[]; people: Person[]; pace: Pace }
const Ctx = createContext<Lib>(null as any);
export const useLib = () => useContext(Ctx);

export function LibProvider({ online, children }: { online: boolean; children: React.ReactNode }) {
  const [d, setD] = useState<Loaded>({ packs: [], cats: [], qs: [], scenes: [], groups: [], people: [], pace: {} }), [ready, setReady] = useState(false);
  const cur = useRef(d);
  const reload = useCallback(async () => { const [p, c, q, s, g, t, w] = await Promise.all(['/packs', '/categories', '/questions', '/scenes', '/groups', '/pace', '/people'].map(x => adm('GET', x))), o = cur.current; const next = { packs: p.ok ? p.data : o.packs, cats: c.ok ? c.data : o.cats, qs: q.ok ? q.data : o.qs, scenes: s.ok ? s.data : o.scenes, groups: g.ok ? g.data : o.groups, pace: t.ok ? t.data : o.pace, people: w.ok && Array.isArray(w.data) ? w.data : o.people }; cur.current = next; setD(next); setReady(true); return next; }, []);
  useEffect(() => { void reload(); }, [reload]);
  const v = useMemo<Lib>(() => ({ ...d, ready, online, reload, catById: new Map(d.cats.map(c => [c.id, c])), qById: new Map(d.qs.map(q => [q.id, q])), topics: [...new Set(d.qs.map(q => q.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')) }), [d, ready, online, reload]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** Selbst angelegte Fragen bekommen vom Server eine Kennung mit q_; mitgelieferte haben feste Kennungen. */
export const isOwn = (q: Q) => q.id.startsWith('q_');
export type Source = '' | 'own' | 'std'; export type Order = '' | 'new' | 'played' | 'long';
export const bySource = (s: Source) => (q: Q) => !s || isOwn(q) === (s === 'own');
export function SourceFilter({ src, setSrc, order, setOrder }: { src: Source; setSrc: (s: Source) => void; order: Order; setOrder: (o: Order) => void }) { return <><select aria-label="Herkunft" value={src} onChange={e => setSrc(e.target.value as Source)}><option value="">Eigene und mitgelieferte</option><option value="own">Eigene Fragen</option><option value="std">Mitgelieferte Fragen</option></select><select aria-label="Sortierung" value={order} onChange={e => setOrder(e.target.value as Order)}><option value="">Übliche Reihenfolge</option><option value="new">Zuletzt erstellt zuerst</option><option value="played">Zuletzt gespielt zuerst</option><option value="long">Am längsten nicht gespielt</option></select></>; }

export const sorted = (l: Q[], o: Order) => { const at = (q: Q) => q.plays[0]?.at ?? 0; return o === 'new' ? l.sort((a, b) => b.created - a.created) : o === 'played' ? l.sort((a, b) => at(b) - at(a)) : o === 'long' ? l.sort((a, b) => at(a) - at(b)) : l; };

export const modeOfCat = (c?: Cat | null): Mode | null => c?.mode ?? (Object.entries(MODE_LABEL).find(([, l]) => l === c?.topic)?.[0] as Mode | undefined) ?? (/konsens/i.test(c?.topic ?? '') ? 'vote' : null);
export const textOf = (t: any): string => (t.mode === 'twist' ? t.twisted : t.mode === 'link' || t.mode === 'pixel' || t.mode === 'sound' ? t.answer : t.mode === 'impostor' ? `${t.prompt}: ${t.word}` : t.prompt) || t.prompt || '';
/** Kurzform der Lösung für Listen. */
export function answerOf(t: any): string {
  switch (t.mode) {
    case 'geo': return t.answer?.label ?? ''; case 'estimate': case 'corridor': return `${Number(t.answer).toLocaleString('de-DE')} ${t.unit}`; case 'rank': return t.items.map((i: any) => i.text).join(' › '); case 'match': return t.pairs.map((p: any) => `${p.left || 'Bild'} = ${p.right || 'Bild'}`).join(' · ');
    case 'link': return t.clues.join(' · '); case 'twist': case 'bluff': return t.answer; case 'unique': return `${t.valid.length} gültige Antworten`; case 'timeline': return `${t.answerYear}`; case 'panic': return `Code ${t.code}`; case 'lineup': return `${t.items.length} Karten: ${t.items.map((i: any) => i.name).join(', ')}`; case 'hilo': return t.items.map((i: any) => i.name).join(' › '); case 'duel': case 'arena': return t.questions.map((q: any) => q.q).join(' · '); default: return t.explain ?? '';
  }
}
export const isProbe = (q: Q) => q.probe ?? !!q.task.practice;
/** Fragen, die bei der eingestellten Länge wirklich gespielt werden (Proben zählen nicht mit). */
export function played(qs: Q[], limit: number, final: boolean): Set<string> { const s = new Set<string>(); let n = 0; for (const q of qs) if (final || isProbe(q) || n++ < limit) s.add(q.id); return s; }
/** Dauer und Umfang eines Spieleabends. */
export function summary(p: Pack, lib: Pick<Lib, 'catById' | 'qById' | 'groups' | 'pace'>, tasksOf: (c: Cat) => string[] = c => c.taskIds) {
  const rounds = (p.show ?? []).flatMap((s, i) => { if (s.k === 'board') return []; const cat = lib.catById.get(s.cat); return [{ i, k: s.k, id: s.cat, cat, mode: modeOfCat(cat), qs: cat ? tasksOf(cat).flatMap(id => { const q = lib.qById.get(id); return q ? [cat.probes && s.k !== 'final' ? { ...q, probe: cat.probes.includes(id) } : q] : []; }) : [] as Q[] }]; });
  const lim = p.rules?.tasksPerMode ?? 4, boards = expandShowSteps(p.show ?? [], p.rules ?? {}).filter(s => s.k === 'board').length;
  const part = rounds.map(r => { const on = played(r.qs, lim, r.k === 'final'); return { qs: r.qs.filter(q => on.has(q.id)) as { task: TaskDef }[], final: r.k === 'final', buzzer: !!r.cat?.buzzer?.on }; });
  const live = { players: p.people?.length || lib.groups.find(g => g.id === p.group)?.members.length || 4, pace: lib.pace };
  return { rounds, live, minutes: rounds.length ? eveningMinutes(part, boards, live) : 0, questions: part.reduce((a, r) => a + r.qs.length, 0) };
}

export interface Todo { t: string; step: number; cat?: string }
/** Was einem Spieleabend zum Spielen noch fehlt. Editor, Übersicht und Startseite nutzen genau diese Prüfung. */
export function todoOf(p: Pack, rounds: ReturnType<typeof summary>['rounds']): Todo[] {
  const out: Todo[] = [], seen = new Set<string>(); if (!p.name.trim()) out.push({ t: 'Der Spieleabend braucht einen Namen.', step: 0 });
  if (!p.show?.length && p.categoryIds?.length) return out;                                    // ältere Abende mit Kategorienwand prüft der Server
  if (!rounds.some(r => r.k !== 'final')) out.push({ t: 'Füge mindestens ein Spiel hinzu.', step: 1 });
  if (!rounds.some(r => r.k === 'final')) out.push({ t: 'Es fehlt ein Finale.', step: 1 }); else if (rounds.filter(r => r.k === 'final').length > 1) out.push({ t: 'Es gibt mehr als ein Finale. Entferne eines davon.', step: 1 });
  for (const r of rounds) {
    const t = r.cat?.title ?? 'Unbekanntes Spiel', add = (x: string) => out.push({ t: x, step: 2, cat: r.id });
    if (!r.cat) { out.push({ t: 'Ein Spiel wurde an anderer Stelle gelöscht. Entferne es aus dem Ablauf.', step: 1 }); continue; }
    if (seen.has(r.id)) out.push({ t: `${t} steht doppelt im Ablauf. Entferne eine der beiden Runden.`, step: 1 }); seen.add(r.id);
    if (!r.qs.length) { add(`${t} hat noch keine Fragen.`); continue; }
    r.qs.forEach((q, i) => { if (q.archived) add(`${t}: Frage ${i + 1} ist archiviert.`); else if (q.problems.length) add(`${t}: Frage ${i + 1} ist unvollständig (${q.problems[0]}).`); });
  }
  return out;
}
/** Vom Server gemeldete Hindernisse je Abend, falls er mehr findet als die Prüfung hier. */
export const blocked = new Map<string, string>();
