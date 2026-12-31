// Ein Spieleabend in Bearbeitung: speichert laufend, erkennt Änderungen von anderer Stelle, kopiert gemeinsam genutzte Spielrunden vor dem Ändern
// und übernimmt den fertigen Stand im Hintergrund für neue Räume.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuzzerOpts, Mode, ShowStep } from '../../../shared/types';
import { MODE_LABEL } from '../../../shared/validate';
import { GAMES } from '../../../shared/games';
import { boardsFor, signature, stock, usualCount } from '../../../shared/plan';
import { nameOf } from '../tv/meta';
import { adm, errText, type Res } from './api';
import { familiar } from './Groups';
import { summary, useLib, type Cat, type Pack } from './lib';
import { guard } from './ui';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';
export type Boards = 'each' | 'two' | 'last' | 'own';
interface CatEdit { taskIds?: string[]; title?: string; buzzer?: BuzzerOpts; kind?: Cat['kind']; probes?: string[] }
const COLOR: Record<string, string> = { geo: '#14d9c0', match: '#8b5cf6', rank: '#ec4899', glitch: '#38bdf8', estimate: '#f5b82e', link: '#3b82f6', unique: '#fb923c', bluff: '#ef4444', corridor: '#14d9c0', twist: '#8b5cf6', pixel: '#8b5cf6', duel: '#ec4899', arena: '#f5b82e', sound: '#14d9c0', timeline: '#38bdf8', panic: '#22c55e', impostor: '#3b82f6', vote: '#22c55e', hilo: '#14d9c0', lineup: '#3b82f6' };
/** Neue Spielrunde in der Bibliothek anlegen. */
export const createRound = (mode: Mode, kind: Cat['kind'], taskIds: string[]) => { const g = GAMES.find(x => x.mode === mode)!; return adm('POST', '/categories', { title: nameOf(mode).slice(0, 40), topic: MODE_LABEL[mode], icon: g.icon, color: COLOR[mode] ?? '#8b5cf6', kind, football: false, blurb: g.short.slice(0, 200), taskIds }); };
export const withBoards = (games: ShowStep[], b: Boards): ShowStep[] => { const last = games.findIndex(s => s.k === 'final'), n = last < 0 ? games.length : last, at = new Set(b === 'two' ? boardsFor(n) : b === 'last' && n ? [n] : []); return games.flatMap((s, i) => (at.has(i) ? [{ k: 'board' } as ShowStep, s] : [s])); };
/** Neue Spiele gleich mit Fragen füllen? Gilt je Abend; „Leer beginnen“ schaltet es aus. */
export const getFill = (id: string) => { try { return localStorage.getItem('adm.fill.' + id) !== '0'; } catch { return true; } };
export const setFill = (id: string, on: boolean) => { try { localStorage.setItem('adm.fill.' + id, on ? '1' : '0'); } catch { /* */ } };
const games = (show: ShowStep[]) => show.filter(s => s.k !== 'board');
export function boardsOf(p: Pack): Boards { if (p.rules?.boardEveryRound) return 'each'; const s = p.show ?? []; for (const b of ['two', 'last'] as const) if (JSON.stringify(withBoards(games(s), b)) === JSON.stringify(s)) return b; return 'own'; }

export function useEvening(id: string) {
  const lib = useLib(), start = lib.packs.find(p => p.id === id)!, [p, setP] = useState<Pack>(start), [edits, setEdits] = useState<Record<string, CatEdit>>({}), [status, setStatus] = useState<SaveState>('saved'), [err, setErr] = useState(''), [tick, setTick] = useState(0), [serverErrs, setServerErrs] = useState<string[]>([]);
  const ref = useRef({ p, edits, cats: lib.cats }); ref.current.p = p; ref.current.edits = edits; ref.current.cats = lib.cats;
  const base = useRef(start.updated), n = useRef(0), busy = useRef(false), changed = useRef(false), key = 'adm.pkdraft.' + id;
  const [recover, setRecover] = useState<any>(() => { try { const d = JSON.parse(localStorage.getItem(key) ?? 'null'); if (d?.p && d.base === start.updated) return d; localStorage.removeItem(key); } catch { /* */ } return null; });
  const forget = () => { try { localStorage.removeItem(key); } catch { /* */ } };
  const touch = () => { n.current++; changed.current = true; setStatus(s => (s === 'conflict' ? s : 'dirty')); setTick(x => x + 1); };
  const setPack = (f: Partial<Pack> | ((p: Pack) => Partial<Pack>)) => { setP(o => (ref.current.p = { ...o, ...(typeof f === 'function' ? f(o) : f) })); touch(); };
  const edit = (cid: string, e: CatEdit) => { setEdits(o => (ref.current.edits = { ...o, [cid]: { ...o[cid], ...e } })); touch(); };

  const fail = (r: Res) => { if (r.status === 409 && r.data?.details?.recordConflict) setStatus('conflict'); else { setStatus('error'); setErr(errText(r)); } return false; };
  const flush = useCallback(async (): Promise<boolean> => {
    while (busy.current) await new Promise(r => setTimeout(r, 80)); if (!n.current) return true;
    busy.current = true; setStatus('saving'); const snap = n.current;
    try {
      const { p: cur, edits: ed, cats } = ref.current;
      for (const [cid, e] of Object.entries(ed)) { const cat = cats.find(c => c.id === cid); if (!cat) continue; const r = await adm('PUT', '/categories/' + cid, { ...cat, ...e, ifUpdated: cat.updated }); if (!r.ok) return fail(r); }
      const r = await adm('PUT', '/packs/' + cur.id, { ...cur, name: cur.name.trim() || start.name, ifUpdated: base.current }); if (!r.ok) { await lib.reload(); return fail(r); }
      base.current = r.data.updated; const d = await lib.reload(); ref.current.cats = d.cats;
      if (n.current === snap) { n.current = 0; setEdits({}); setStatus('saved'); setErr(''); forget(); } else setStatus('dirty');
      return true;
    } finally { busy.current = false; }
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!tick) return; try { localStorage.setItem(key, JSON.stringify({ ts: Date.now(), base: base.current, p: ref.current.p, edits: ref.current.edits })); } catch { /* */ } if (status === 'conflict') return; const h = setTimeout(() => void flush(), 700); return () => clearTimeout(h); }, [tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (status !== 'error') return; const h = setTimeout(() => void flush(), 6000); return () => clearTimeout(h); }, [status, flush, tick]);

  /** Übernimmt den aktuellen Stand für neue Räume. false = noch nicht spielbar. */
  const sync = useCallback(async () => { if (!(await flush())) return false; const r = await adm('POST', `/packs/${id}/sync`); setServerErrs(r.ok ? r.data.errors : [errText(r)]); if (r.ok && r.data.changed) await lib.reload(); if (r.ok) changed.current = false; return !!(r.ok && r.data.ready); }, [flush, id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const peek = useCallback(async () => { const r = await adm('GET', `/packs/${id}/analysis`); if (r.ok) setServerErrs(r.data.errors); }, [id]);
  useEffect(() => { guard.dirty = status !== 'saved'; guard.flush = flush; }, [status, flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (n.current) e.preventDefault(); }, bye = () => { if (changed.current && !n.current) void fetch(`/api/admin/packs/${id}/sync`, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-outplay-admin': '1' }, body: '{}' }); };
    window.addEventListener('beforeunload', warn); window.addEventListener('pagehide', bye); return () => { window.removeEventListener('beforeunload', warn); window.removeEventListener('pagehide', bye); guard.dirty = false; guard.flush = null; if (changed.current) void adm('POST', `/packs/${id}/sync`).then(r => { if (r.ok && r.data.changed) void lib.reload(); }); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Spiele
  const view = useMemo(() => { const m = new Map(lib.catById); for (const [k, e] of Object.entries(edits)) { const c = m.get(k); if (c) m.set(k, { ...c, ...e } as Cat); } return summary(p, { catById: m, qById: lib.qById }); }, [p, edits, lib]);
  const boards = boardsOf(p), setGames = (g: ShowStep[], b: Boards = boardsOf(ref.current.p)) => setPack(o => ({ show: b === 'own' ? keepBoards(o.show ?? [], g) : withBoards(g, b), rules: { ...o.rules, boardEveryRound: b === 'each' } }));
  const usedSigs = () => new Set(view.rounds.flatMap(r => r.qs.map(q => signature(q.task))));
  /** Freie Fragen eines Spiels: vollständig, nicht archiviert, inhaltlich noch nicht im Abend. */
  const free = (m: Mode) => { const u = usedSigs(); return (stock(lib.qs).main.get(m) ?? []).filter(q => !u.has(signature(q.task))); };
  const group = lib.groups.find(g => g.id === p.group), known = (qid: string) => { const q = lib.qById.get(qid); return q ? familiar(q, group) : null; };
  const add = async (m: Mode, kind: 'round' | 'final' = 'round', cat?: Cat): Promise<string | null> => {
    let c = cat; if (!c) { const pick = !getFill(id) ? [] : free(m).sort(() => Math.random() - 0.5).sort((a, b) => Number(!!known(a.id)) - Number(!!known(b.id)) || (lib.qById.get(a.id)?.usedIn.length ?? 0) - (lib.qById.get(b.id)?.usedIn.length ?? 0)).slice(0, usualCount(m)); const r = await createRound(m, kind === 'final' ? 'final' : 'tile', pick.map(q => q.id)); if (!r.ok) { setErr(errText(r)); return null; } c = r.data as Cat; await lib.reload(); }
    const g = games(ref.current.p.show ?? []).filter(s => kind !== 'final' || s.k !== 'final'), step: ShowStep = { k: kind === 'final' ? 'final' : c.kind === 'surprise' ? 'surprise' : 'round', cat: c.id }, f = g.findIndex(s => s.k === 'final'); g.splice(f < 0 ? g.length : f, 0, step); setGames(g); return c.id;
  };
  /** Wird die Runde auch in anderen Abenden verwendet, bekommt dieser Abend vor der ersten Änderung eine eigene Kopie. */
  const own = async (cid: string): Promise<string> => {
    const cat = ref.current.cats.find(c => c.id === cid)!; if (!cat.usedInPacks.some(u => u.id !== id)) return cid;
    const d = await adm('POST', `/categories/${cid}/duplicate`, { copyQuestions: false }); if (!d.ok) throw new Error(errText(d)); const u = await adm('PUT', '/categories/' + d.data.id, { ...cat, ...ref.current.edits[cid], disabled: false, ifUpdated: d.data.updated }); if (!u.ok) throw new Error(errText(u));
    ref.current.cats = (await lib.reload()).cats; setPack(o => ({ show: (o.show ?? []).map(s => (s.k !== 'board' && s.cat === cid ? { ...s, cat: d.data.id } : s)) })); return d.data.id;
  };
  const change = async (cid: string, e: CatEdit | ((ids: string[]) => string[])) => { try { const c = await own(cid), cur = ref.current.edits[c]?.taskIds ?? ref.current.cats.find(x => x.id === c)!.taskIds; edit(c, typeof e === 'function' ? { taskIds: e(cur) } : e); return c; } catch (x: any) { setErr(x.message); setStatus('error'); return cid; } };
  const move = (from: number, to: number) => { const g = games(ref.current.p.show ?? []), [m] = g.splice(from, 1); g.splice(to, 0, m); setGames(g); };
  const remove = (cid: string) => { const before = ref.current.p.show, rules = ref.current.p.rules; setGames(games(before ?? []).filter(s => (s as { cat?: string }).cat !== cid)); return () => setPack({ show: before, rules }); };
  const surprise = async (cid: string, on: boolean) => { const c = await change(cid, { kind: on ? 'surprise' : 'tile' }); setPack(o => ({ show: (o.show ?? []).map(s => (s.k !== 'board' && s.cat === c ? { ...s, k: on ? 'surprise' : 'round' } : s)) })); };

  const problems = useMemo(() => { const out: { t: string; step: number; cat?: string }[] = []; if (!p.name.trim()) out.push({ t: 'Der Spieleabend braucht einen Namen.', step: 0 }); if (!view.rounds.some(r => r.k !== 'final')) out.push({ t: 'Füge mindestens ein Spiel hinzu.', step: 1 }); if (!view.rounds.some(r => r.k === 'final')) out.push({ t: 'Es fehlt ein Finale.', step: 1 });
    for (const r of view.rounds) { const t = r.cat?.title ?? 'Unbekanntes Spiel'; if (!r.cat) out.push({ t: 'Ein Spiel wurde an anderer Stelle gelöscht. Entferne es aus dem Ablauf.', step: 1 }); else if (!r.qs.length) out.push({ t: `${t} hat noch keine Fragen.`, step: 2, cat: r.id }); for (const q of r.qs) if (q.archived || q.problems.length) out.push({ t: `${t}: Frage ${r.qs.indexOf(q) + 1} ist ${q.archived ? 'archiviert' : 'unvollständig'}.`, step: 2, cat: r.id }); } return out; }, [p.name, view]);
  const copyMine = async () => { const r = await adm('POST', '/packs', { ...ref.current.p, name: (ref.current.p.name + ' (Kopie)').slice(0, 60) }); if (r.ok) { forget(); n.current = 0; changed.current = false; guard.dirty = false; await lib.reload(); return r.data.id as string; } setErr(errText(r)); return null; };
  const takeTheirs = async () => { forget(); n.current = 0; const d = await lib.reload(), x = d.packs.find(y => y.id === id); if (x) { base.current = x.updated; setP(x); setEdits({}); setStatus('saved'); setErr(''); } };
  const restore = () => { setP((ref.current.p = recover.p)); setEdits((ref.current.edits = recover.edits ?? {})); setRecover(null); touch(); };
  return { p, group, setPack, setRules: (r: any) => setPack(o => ({ rules: { ...o.rules, ...r } })), status, err, clearErr: () => setErr(''), flush, sync, peek, serverErrs, view, boards, setBoards: (b: Boards) => setGames(games(ref.current.p.show ?? []), b), free, add, change, move, remove, surprise, problems, copyMine, takeTheirs, recover, restore, dropRecover: () => { forget(); setRecover(null); } };
}
export type Evening = ReturnType<typeof useEvening>;
/** Eigene Verteilung der Zwischenstände: jeder bleibt hinter derselben Zahl von Spielen, das Finale bleibt am Ende. */
function keepBoards(old: ShowStep[], g: ShowStep[]): ShowStep[] { const at = new Set<number>(); let k = 0; for (const s of old) if (s.k === 'board') at.add(k); else k++; const fin = g.findIndex(s => s.k === 'final'), end = fin < 0 ? g.length : fin; if (at.has(k - 1)) { at.delete(k - 1); at.add(end); } return g.flatMap((s, i) => (at.has(i) && i > 0 && i <= end ? [{ k: 'board' } as ShowStep, s] : [s])); }
