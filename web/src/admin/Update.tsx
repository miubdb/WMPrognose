// Aktualisierung (neue Inhalte, neue Paketversionen, Archivierung alter Pakete) – mit eindeutigem Status:
// keine Aktualisierung nötig · verfügbar · läuft · abgeschlossen · teilweise · Fehler. Nichts passiert ohne Bestätigung.
import { useCallback, useEffect, useState } from 'react';
import { adm, errText } from './api';
import { useConfirm } from './ui';

export type UpdState = 'loading' | 'clean' | 'available' | 'running' | 'done' | 'partial' | 'error';
interface Plan { rows: { id: string; name: string; action: string; needsUpdate: boolean; needsRename: boolean }[]; archive: string[]; update: string[]; rename: string[]; install: boolean; clean: boolean }

export function summaryOf(p: Plan): string[] {
  const out: string[] = [];
  if (p.install) out.push('Neue Fragen und Spieleabende kommen dazu.');
  if (p.update.length) out.push(`${p.update.length} Spieleabend${p.update.length > 1 ? 'e bekommen' : ' bekommt'} eine neue Fassung.`);
  if (p.archive.length) out.push(`${p.archive.length} ältere${p.archive.length > 1 ? ' Spieleabende wandern' : 'r Spieleabend wandert'} ins Archiv.`);
  if (p.rename.length) out.push('Ein Spieleabend wird umbenannt.');
  return out;
}

export function useUpdate(bump: () => void) {
  const [plan, setPlan] = useState<Plan | null>(null); const [state, setState] = useState<UpdState>('loading'); const [msg, setMsg] = useState(''); const [rest, setRest] = useState<string[]>([]);
  const { ask, node } = useConfirm();
  const load = useCallback(async (keep = false) => { const r = await adm('GET', '/cleanup'); if (!r.ok) { setState('error'); setMsg(errText(r)); return null; } setPlan(r.data); if (!keep) setState(r.data.clean ? 'clean' : 'available'); return r.data as Plan; }, []);
  useEffect(() => { load(); }, [load]);
  const run = async () => {
    if (!plan || plan.clean) return;
    const lines = summaryOf(plan);
    const ok = await ask({ title: 'Neue Inhalte übernehmen?', confirmLabel: 'Übernehmen', text: <><ul>{lines.map(l => <li key={l}>{l}</li>)}</ul><p>Vorher wird automatisch eine Sicherung angelegt. Deine eigenen Fragen und laufende Shows bleiben unverändert.</p></> });
    if (!ok) return;
    setState('running'); setMsg('');
    const r = await adm('POST', '/cleanup', {});
    if (!r.ok) { setState('error'); setMsg(errText(r)); await load(true); return; }
    bump();
    const after = await load(true);          // Status wirklich neu bestimmen – keine widersprüchlichen Meldungen
    if (after?.clean) { setState('done'); setMsg(`Neue Inhalte sind da. Eine Sicherung wurde angelegt${r.data.backupFile ? `: ${r.data.backupFile}` : ''}.`); setRest([]); }
    else { setState('partial'); setRest(after ? summaryOf(after) : []); setMsg('Nicht alles konnte übernommen werden:'); }
  };
  return { plan, state, msg, rest, run, reload: load, node };
}

/** Hinweis auf der Startseite bzw. in den Einstellungen. Ohne Neuigkeiten unsichtbar. */
export function UpdateBar({ u, always }: { u: ReturnType<typeof useUpdate>; always?: boolean }) {
  if (u.state === 'loading' || u.state === 'clean') return always ? <p className="mut">Alle mitgelieferten Fragen und Spieleabende sind aktuell.</p> : null;
  return <div className={`note ${u.state === 'error' ? 'warn' : ''}`} role="status"><span>{u.state === 'available' && u.plan ? <>Neue mitgelieferte Inhalte: {summaryOf(u.plan).join(' ')}</> : u.state === 'running' ? 'Neue Inhalte werden übernommen …' : u.msg}{u.state === 'partial' && ' ' + u.rest.join(' ')}</span>{(u.state === 'available' || u.state === 'error') && <button className="btn" onClick={u.state === 'error' ? () => void u.reload() : u.run}>{u.state === 'error' ? 'Erneut prüfen' : 'Übernehmen'}</button>}{u.node}</div>;
}
