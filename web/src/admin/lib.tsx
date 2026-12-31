// Gemeinsamer Datenbestand der Verwaltung: Spieleabende, Spielrunden, Fragen, Szenen.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Mode, ShowStep, TaskDef } from '../../../shared/types';
import { MODE_LABEL } from '../../../shared/validate';
import { eveningMinutes } from '../../../shared/plan';
import { expandShowSteps } from '../../../shared/util';
import type { Scene } from '../../../shared/scenes';
import { adm } from './api';

export interface Q { id: string; mode: Mode; topic: string; archived: boolean; task: any; updated: number; created: number; problems: string[]; usedIn: { id: string; title: string }[] }
export interface Cat { id: string; title: string; topic: string; icon: string; color: string; kind: 'tile' | 'surprise' | 'final'; taskIds: string[]; blurb: string; disabled?: boolean; buzzer?: any; mode: Mode | null; updated: number; usedInPacks: { id: string; name: string }[] }
export interface Pack { id: string; name: string; description: string; show?: ShowStep[]; categoryIds: string[]; status: 'draft' | 'published' | 'archived'; currentVersion: number | null; versions: number; updated: number; rules: any }
export interface Lib { packs: Pack[]; cats: Cat[]; qs: Q[]; scenes: Scene[]; ready: boolean; online: boolean; catById: Map<string, Cat>; qById: Map<string, Q>; reload: () => Promise<Loaded>; topics: string[] }
interface Loaded { packs: Pack[]; cats: Cat[]; qs: Q[]; scenes: Scene[] }
const Ctx = createContext<Lib>(null as any);
export const useLib = () => useContext(Ctx);

export function LibProvider({ online, children }: { online: boolean; children: React.ReactNode }) {
  const [d, setD] = useState<Loaded>({ packs: [], cats: [], qs: [], scenes: [] }), [ready, setReady] = useState(false);
  const cur = useRef(d);
  const reload = useCallback(async () => { const [p, c, q, s] = await Promise.all(['/packs', '/categories', '/questions', '/scenes'].map(x => adm('GET', x))), o = cur.current; const next = { packs: p.ok ? p.data : o.packs, cats: c.ok ? c.data : o.cats, qs: q.ok ? q.data : o.qs, scenes: s.ok ? s.data : o.scenes }; cur.current = next; setD(next); setReady(true); return next; }, []);
  useEffect(() => { void reload(); }, [reload]);
  const v = useMemo<Lib>(() => ({ ...d, ready, online, reload, catById: new Map(d.cats.map(c => [c.id, c])), qById: new Map(d.qs.map(q => [q.id, q])), topics: [...new Set(d.qs.map(q => q.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')) }), [d, ready, online, reload]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** Selbst angelegte Fragen bekommen vom Server eine Kennung mit q_; mitgelieferte haben feste Kennungen. */
export const isOwn = (q: Q) => q.id.startsWith('q_');
export type Source = '' | 'own' | 'std'; export type Order = '' | 'new';
export const bySource = (s: Source) => (q: Q) => !s || isOwn(q) === (s === 'own');
export function SourceFilter({ src, setSrc, order, setOrder }: { src: Source; setSrc: (s: Source) => void; order: Order; setOrder: (o: Order) => void }) { return <><select aria-label="Herkunft" value={src} onChange={e => setSrc(e.target.value as Source)}><option value="">Eigene und mitgelieferte</option><option value="own">Eigene Fragen</option><option value="std">Mitgelieferte Fragen</option></select><select aria-label="Sortierung" value={order} onChange={e => setOrder(e.target.value as Order)}><option value="">Übliche Reihenfolge</option><option value="new">Zuletzt erstellt zuerst</option></select></>; }

export const modeOfCat = (c?: Cat | null): Mode | null => c?.mode ?? (Object.entries(MODE_LABEL).find(([, l]) => l === c?.topic)?.[0] as Mode | undefined) ?? null;
export const textOf = (t: any): string => (t.mode === 'twist' ? t.twisted : t.mode === 'link' || t.mode === 'pixel' || t.mode === 'sound' ? t.answer : t.mode === 'impostor' ? `${t.prompt}: ${t.word}` : t.prompt) || t.prompt || '';
/** Kurzform der Lösung für Listen. */
export function answerOf(t: any): string {
  switch (t.mode) {
    case 'geo': return t.answer?.label ?? ''; case 'estimate': case 'corridor': return `${Number(t.answer).toLocaleString('de-DE')} ${t.unit}`; case 'rank': return t.items.map((i: any) => i.text).join(' › '); case 'match': return t.pairs.map((p: any) => `${p.left} = ${p.right}`).join(' · ');
    case 'link': return t.clues.join(' · '); case 'twist': case 'bluff': return t.answer; case 'unique': return `${t.valid.length} gültige Antworten`; case 'timeline': return `${t.answerYear}`; case 'panic': return `Code ${t.code}`; case 'hilo': return t.items.map((i: any) => i.name).join(' › '); case 'duel': case 'arena': return t.questions.map((q: any) => q.q).join(' · '); default: return t.explain ?? '';
  }
}
/** Fragen, die bei der eingestellten Länge wirklich gespielt werden (Proben zählen nicht mit). */
export function played(qs: Q[], limit: number, final: boolean): Set<string> { const s = new Set<string>(); let n = 0; for (const q of qs) if (final || q.task.practice || n++ < limit) s.add(q.id); return s; }
/** Dauer und Umfang eines Spieleabends. */
export function summary(p: Pack, lib: Pick<Lib, 'catById' | 'qById'>, tasksOf: (c: Cat) => string[] = c => c.taskIds) {
  const rounds = (p.show ?? []).flatMap((s, i) => { if (s.k === 'board') return []; const cat = lib.catById.get(s.cat); return [{ i, k: s.k, id: s.cat, cat, mode: modeOfCat(cat), qs: cat ? tasksOf(cat).flatMap(id => lib.qById.get(id) ?? []) : [] }]; });
  const lim = p.rules?.tasksPerMode ?? 4, boards = expandShowSteps(p.show ?? [], p.rules ?? {}).filter(s => s.k === 'board').length;
  const part = rounds.map(r => { const on = played(r.qs, lim, r.k === 'final'); return { qs: r.qs.filter(q => on.has(q.id)) as { task: TaskDef }[], final: r.k === 'final' }; });
  return { rounds, minutes: rounds.length ? eveningMinutes(part, boards) : 0, questions: part.reduce((a, r) => a + r.qs.length, 0) };
}
