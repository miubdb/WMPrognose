// Spielgruppen (z. B. „Grafrather Freunde“) und die Frage, wer was schon gespielt hat.
import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { useLib, type Group, type Q } from './lib';
import { Dialog, Empty, fmtDate, plural, RowMenu, useConfirm } from './ui';

/** Kennt die Gruppe die Frage? „own“ = zusammen gespielt, sonst haben einzelne Mitglieder sie in anderer Runde gesehen. */
export function familiar(q: Q, g?: Group | null): { own: boolean; at: number; text: string } | null {
  if (!g) return null; const own = q.plays.find(p => p.group === g.id); if (own) return { own: true, at: own.at, text: `gespielt am ${fmtDate(own.at)}` };
  const low = new Map(g.members.map(m => [m.toLowerCase(), m])), who = new Map<string, number>(); for (const p of q.plays) for (const w of p.who) { const m = low.get(w.toLowerCase()); if (m && !who.has(m)) who.set(m, p.at); }
  return who.size ? { own: false, at: Math.max(...who.values()), text: `${[...who.keys()].slice(0, 3).join(', ')} ${who.size > 1 ? 'kennen' : 'kennt'} sie schon` } : null;
}
/** Kurzer Vermerk für Listen: zuletzt gespielt, von wem. */
export const playedText = (q: Q) => { const p = q.plays[0]; return p ? `gespielt am ${fmtDate(p.at)}${p.name ? ` von ${p.name}` : ''}${q.plays.length > 1 ? `, insgesamt ${q.plays.length}-mal` : ''}` : ''; };

export type Hist = '' | 'new' | 'done';
export const byHist = (h: Hist, g?: Group | null) => (q: Q) => !h || (g ? !!familiar(q, g) : q.plays.length > 0) === (h === 'done');
export function HistFilter({ h, setH, group, setGroup }: { h: Hist; setH: (h: Hist) => void; group: string; setGroup: (g: string) => void }) {
  const { groups } = useLib(); return <>{groups.length > 0 && <select aria-label="Spielgruppe" value={group} onChange={e => setGroup(e.target.value)}><option value="">Alle Gruppen</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
    <select aria-label="Historie" value={h} onChange={e => setH(e.target.value as Hist)}><option value="">Alle Fragen</option><option value="new">{group ? 'Neu für diese Gruppe' : 'Noch nie gespielt'}</option><option value="done">Bereits gespielt</option></select></>;
}

export function GroupSelect({ value, set, label = 'Spielgruppe (freiwillig)' }: { value: string; set: (id: string) => void; label?: string }) {
  const { groups } = useLib(), [neu, setNeu] = useState(false), g = groups.find(x => x.id === value);
  return <div className="field"><span>{label}</span><select aria-label={label} value={g ? value : ''} onChange={e => (e.target.value === '+' ? setNeu(true) : set(e.target.value))}><option value="">Keine Gruppe</option>{groups.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="+">Neue Gruppe anlegen …</option></select>{g && <small>{g.members.length ? g.members.join(', ') : 'Noch keine Teilnehmer eingetragen'}</small>}
    {neu && <GroupDialog onClose={() => setNeu(false)} onSaved={x => { setNeu(false); set(x.id); }} />}</div>;
}
function GroupDialog({ g, onClose, onSaved }: { g?: Group; onClose: () => void; onSaved: (g: Group) => void }) {
  const lib = useLib(), [name, setName] = useState(g?.name ?? ''), [mem, setMem] = useState((g?.members ?? []).join('\n')), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); const r = await adm(g ? 'PUT' : 'POST', g ? '/groups/' + g.id : '/groups', { name, members: mem.split(/[\n,]/) }); if (r.ok) await lib.reload(); setBusy(false); if (r.ok) onSaved(r.data); else setErr(errText(r)); };
  return <Dialog title={g ? 'Gruppe bearbeiten' : 'Neue Spielgruppe'} onClose={onClose} actions={<>{err && <span className="bad grow" role="alert">{err}</span>}<button className="btn primary" disabled={busy || !name.trim()} onClick={save}>Speichern</button></>}>
    <label className="field"><span>Name</span><input autoFocus value={name} maxLength={40} placeholder="z. B. Grafrather Freunde" onChange={e => setName(e.target.value)} /></label>
    <label className="field"><span>Teilnehmer, einer je Zeile</span><textarea rows={6} value={mem} placeholder={'Anna\nBen'} onChange={e => setMem(e.target.value)} /><small>So wie sie sich am Handy nennen. Daran wird erkannt, wer eine Frage schon kennt.</small></label></Dialog>;
}
export function Groups() {
  const lib = useLib(), [edit, setEdit] = useState<Group | 'new' | null>(null), { ask, node } = useConfirm();
  return <><div className="shead"><p className="grow mut">Für jede Gruppe wird festgehalten, welche Fragen sie wirklich gespielt hat. Testshows zählen nicht.</p><button className="btn primary" onClick={() => setEdit('new')}><Icon n="plus" />Neue Gruppe</button></div>
    <div className="rows">{lib.groups.map(g => <div className="qrow" key={g.id}><button className="gmain" onClick={() => setEdit(g)}><b>{g.name}</b><small>{g.members.join(', ') || 'Noch keine Teilnehmer'}</small></button><small className="mut">{g.played.n ? `${plural(g.played.n, 'Frage', 'Fragen')} gespielt, zuletzt am ${fmtDate(g.played.last ?? 0)}` : 'noch nichts gespielt'}</small>
      <RowMenu><button onClick={() => setEdit(g)}>Bearbeiten</button><button className="danger" onClick={async () => { if (await ask({ title: `„${g.name}“ löschen?`, text: <p>Fragen und Abende bleiben erhalten, ebenso der Vermerk, wann gespielt wurde.</p>, confirmLabel: 'Löschen', danger: true })) { await adm('DELETE', '/groups/' + g.id); await lib.reload(); } }}>Löschen</button></RowMenu></div>)}</div>
    {!lib.groups.length && <Empty title="Noch keine Spielgruppe" text="Zum Beispiel eine für die Kickbase-Runde und eine für die Freunde." />}
    {edit && <GroupDialog g={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />}{node}</>;
}
