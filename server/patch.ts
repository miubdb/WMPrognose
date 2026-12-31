// Gezielte Anpassung eines einzelnen Spieleabends (Datei app/anpassung.json im Download, nie im Repository).
// Läuft genau einmal je Kennung, vorher wird die Datenbank gesichert, alles passiert in einem Schritt oder gar nicht.
//  • fix: Text nur ersetzen, wenn noch der bekannte alte Text dasteht. Selbst Geändertes bleibt und wird gemeldet.
//  • set: Zeiten und Punkte nur für diesen Abend. Nutzt ein anderer Abend die Frage mit, bekommt dieser Abend eine eigene Kopie.
import { ApiError, type ContentService } from './content';
import type { PackRules } from '../shared/types';

export interface QuestionPatch { fix?: Record<string, [string, string]>; add?: Record<string, string[]>; drop?: Record<string, string[]>; names?: string[]; set?: Record<string, unknown> }
export interface EveningPatch { id: string; pack: string; name: string; rules?: Partial<PackRules>; rounds?: Record<string, { fix?: Record<string, [string, string]>; set?: Record<string, unknown> }>; questions: Record<string, QuestionPatch> }
export interface PatchReport { state: 'fehlt' | 'schon erledigt' | 'angewendet'; texts: number; questions: number; copies: number; notes: string[]; ready?: boolean; errors?: string[] }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const at = (o: any, path: string[]) => path.reduce((x, k) => x?.[k], o);
/** Pfad „valid.USA.variants“: In Listen mit Namen wird über den Namen gesucht. */
function list(o: any, path: string): string[] | null { let x = o; for (const k of path.split('.')) x = Array.isArray(x) ? x.find(y => y?.name === k) : x?.[k]; return Array.isArray(x) ? x : null; }

function fixes(o: any, fix: Record<string, [string, string]> | undefined, where: string, r: PatchReport): boolean {
  let hit = false;
  for (const [path, [alt, neu]] of Object.entries(fix ?? {})) {
    const p = path.split('.'), last = p.pop()!, box = at(o, p), cur = box?.[last];
    if (cur === neu) continue;
    if (cur !== alt) { r.notes.push(`${where}: Text wurde von dir geändert und bleibt so („${String(cur ?? '').slice(0, 70)}“)`); continue; }
    box[last] = neu; r.texts++; hit = true;
  }
  return hit;
}

export function applyPatch(C: ContentService, p: EveningPatch, backup: () => boolean): PatchReport {
  const r: PatchReport = { state: 'fehlt', texts: 0, questions: 0, copies: 0, notes: [] };
  if (C.flag('anpassung:' + p.id)) return { ...r, state: 'schon erledigt' };
  const pack = C.listPacksView().find(x => x.id === p.pack && x.name === p.name) ?? C.listPacksView().find(x => x.id === p.pack); if (!pack) return r;
  if (!backup()) throw new Error('Die Sicherung vor der Anpassung konnte nicht angelegt werden, deshalb wurde nichts geändert.');
  C.tx(() => {
    const mine = new Set((pack.show ?? []).flatMap(s => (s.k === 'board' ? [] : [s.cat]))), all = C.listCategories(), rounds = all.filter(c => mine.has(c.id));
    const others = [...new Set(all.flatMap(c => c.usedInPacks.map(x => x.id)))].filter(x => x !== p.pack);
    const swap = new Map<string, string>();                                  // Frage → eigene Kopie dieses Abends
    C.withSync(others, () => {
      for (const [qid, q] of Object.entries(p.questions)) {
        if (!rounds.some(c => c.taskIds.includes(qid))) { r.notes.push(`Frage ${qid} ist nicht mehr in diesem Abend und bleibt unverändert`); continue; }
        const cur = C.getQuestion(qid), task: any = structuredClone(cur.task), where = `„${String(task.prompt).slice(0, 50)}“`;
        // Inhaltliche Korrekturen gelten für die Frage selbst, also überall
        let hit = fixes(task, q.fix, where, r);
        for (const [path, xs] of Object.entries(q.add ?? {})) { const l = list(task, path); for (const x of xs) if (l && !l.includes(x)) { l.push(x); hit = true; } }
        for (const [path, xs] of Object.entries(q.drop ?? {})) { const l = list(task, path); for (const x of xs) { const i = l?.indexOf(x) ?? -1; if (i >= 0) { l!.splice(i, 1); hit = true; } } }
        for (const name of q.names ?? []) if (!task.valid.some((v: any) => v.name.toLowerCase() === name.toLowerCase())) { task.valid.push({ name, variants: [] }); hit = true; }
        if (hit) C.updateQuestion(qid, { task });
        // Zeiten und Punkte nur hier
        const own = { ...task, ...(q.set ?? {}) };
        if (!same(own, task)) {
          if (cur.usedIn.some((u: any) => !mine.has(u.id))) { const id = `${qid}-${p.id}`; C.createQuestion({ task: own, topic: cur.topic }, id); swap.set(qid, id); r.copies++; }
          else C.updateQuestion(qid, { task: own });
        }
        if (hit || !same(own, task)) r.questions++;
      }
    });
    for (const c of rounds) {
      const x: any = { ...c, taskIds: c.taskIds.map(i => swap.get(i) ?? i), ...(c.probes ? { probes: c.probes.map(i => swap.get(i) ?? i) } : {}) }, rp = p.rounds?.[c.id];
      fixes(x, rp?.fix, `Spiel „${c.title}“`, r); Object.assign(x, rp?.set ?? {}); C.updateCategory(c.id, x);
    }
    C.updatePack(p.pack, { ...pack, rules: { ...pack.rules, ...(p.rules ?? {}) } });
    const s = C.sync(p.pack); r.ready = s.ready; r.errors = s.errors;
    if (!s.ready) throw new ApiError(422, 'Der Abend wäre nach der Anpassung nicht spielbar: ' + s.errors.join('; '));
    C.flag('anpassung:' + p.id, new Date().toISOString());
  });
  return { ...r, state: 'angewendet' };
}
