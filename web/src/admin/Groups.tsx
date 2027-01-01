// Personen und Spielgruppen (z. B. „Grafrather Freunde“) und die Frage, wer was schon kennt.
import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { useLib, type Group, type Lib, type Pack, type Person, type Q } from './lib';
import { Dialog, Empty, fmtDate, plural, RowMenu, Toast, useConfirm, useToast } from './ui';

/** Für wen wird geplant? Personen zählen; ohne Personen zählt die Gruppe als Ganzes. */
export interface Who { ids: string[]; group?: string; label: string }
const personOf = (lib: Lib, name: string) => { const n = name.toLowerCase(); return lib.people.find(p => p.name.toLowerCase() === n || p.aliases.some(a => a.toLowerCase() === n)); };
export const membersOf = (lib: Lib, g?: Group | null) => (g?.members ?? []).flatMap(m => personOf(lib, m)?.id ?? []);
export function whoOf(lib: Lib, group?: string, people?: string[]): Who | null { const g = lib.groups.find(x => x.id === group), ids = (people ?? membersOf(lib, g)).filter(i => lib.people.some(p => p.id === i)); return ids.length || g ? { ids, group: g?.id, label: g && !people ? g.name : ids.map(i => lib.people.find(p => p.id === i)!.name).join(', ') || g!.name } : null; }
export const whoOfPack = (lib: Lib, p: Pick<Pack, 'group' | 'people'>) => whoOf(lib, p.group, p.people?.length ? p.people : undefined);

export type Level = 'none' | 'some' | 'all';
/** none = neu für alle (grün), some = einzelne kennen sie (gelb), all = alle kennen sie (rot). Kopien derselben Frage zählen mit. */
export function familiar(q: Q, w: Who | null, lib: Pick<Lib, 'people'>): { level: Level; at: number; text: string } {
  const none = { level: 'none' as const, at: 0, text: 'neu für alle' }; if (!w || !q.plays.length) return none;
  if (!w.ids.length) { const p = q.plays.find(x => x.group === w.group); return p ? { level: 'all', at: p.at, text: `gespielt am ${fmtDate(p.at)}` } : none; }
  const seen = new Map<string, { at: number; probe: boolean }>(); for (const p of q.plays) for (const i of p.people ?? []) if (w.ids.includes(i)) { const o = seen.get(i); if (!o) seen.set(i, { at: p.at, probe: !!p.practice }); else if (!p.practice) o.probe = false; }
  if (!seen.size) return none; const at = Math.max(...[...seen.values()].map(x => x.at)), probe = [...seen.values()].every(x => x.probe) ? ', nur als Probe' : '', names = [...seen.keys()].map(i => lib.people.find(p => p.id === i)?.name ?? '?');
  return seen.size === w.ids.length ? { level: 'all', at, text: `${w.ids.length > 1 ? 'alle kennen sie' : `${names[0]} kennt sie`}${probe}, zuletzt am ${fmtDate(at)}` } : { level: 'some', at, text: `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` und ${names.length - 3} weitere` : ''} ${names.length > 1 ? 'kennen' : 'kennt'} sie${probe}, zuletzt am ${fmtDate(at)}` };
}
const WORD: Record<Level, string> = { none: 'Neu für alle', some: 'Einzelne kennen sie', all: 'Alle kennen sie' };
/** Ampel vor einer Frage: Farbe und Form unterscheiden sich, damit sie auch ohne Farbsehen lesbar ist. */
export const Light = ({ level, title }: { level: Level; title?: string }) => <i className={`light ${level}`} role="img" aria-label={WORD[level]} title={title ?? WORD[level]} />;
export const Legend = () => <p className="legend">{(['none', 'some', 'all'] as const).map(l => <span key={l}><Light level={l} />{WORD[l]}</span>)}</p>;

/** Kurzer Vermerk für Listen: zuletzt gespielt, von wem. */
export const playedText = (q: Q) => { const p = q.plays[0]; return p ? `${p.practice ? 'als Probe ' : ''}gespielt am ${fmtDate(p.at)}${p.name ? ` von ${p.name}` : ''}${q.plays.length > 1 ? `, insgesamt ${q.plays.length}-mal` : ''}` : ''; };
export const lastPlay = (q: Q) => q.plays[0]?.at ?? 0;

export type Hist = '' | 'new' | 'done';
export const byHist = (h: Hist, w: Who | null, lib: Pick<Lib, 'people'>) => (q: Q) => !h || (w ? familiar(q, w, lib).level !== 'none' : q.plays.length > 0) === (h === 'done');
/** value: '' = alle, g:<Gruppe>, p:<Person>, e = Teilnehmer dieses Abends */
export const whoOfKey = (lib: Lib, k: string, evening?: Who | null) => (k === 'e' ? evening ?? null : k.startsWith('g:') ? whoOf(lib, k.slice(2)) : k.startsWith('p:') ? whoOf(lib, undefined, [k.slice(2)]) : null);
export function HistFilter({ h, setH, who, setWho, evening }: { h: Hist; setH: (h: Hist) => void; who: string; setWho: (g: string) => void; evening?: Who | null }) {
  const { groups, people } = useLib(); return <>{(groups.length > 0 || people.length > 0) && <select aria-label="Für wen" value={who} onChange={e => setWho(e.target.value)}><option value="">Egal, wer mitspielt</option>{evening && <option value="e">Dieser Abend: {evening.label.slice(0, 40)}</option>}{groups.length > 0 && <optgroup label="Gruppen">{groups.map(g => <option key={g.id} value={'g:' + g.id}>{g.name}</option>)}</optgroup>}{people.length > 0 && <optgroup label="Personen">{people.map(p => <option key={p.id} value={'p:' + p.id}>{p.name}</option>)}</optgroup>}</select>}
    <select aria-label="Historie" value={h} onChange={e => setH(e.target.value as Hist)}><option value="">Neue und bekannte</option><option value="new">{who ? 'Nur neue für alle' : 'Noch nie gespielt'}</option><option value="done">{who ? 'Nur bekannte' : 'Bereits gespielt'}</option></select></>;
}

/** Gruppe wählen und einzelne Personen an- oder abwählen. */
export function WhoPicker({ group, people, set, label = 'Wer spielt mit? (freiwillig)' }: { group: string; people?: string[]; set: (v: { group?: string; people?: string[] }) => void; label?: string }) {
  const lib = useLib(), g = lib.groups.find(x => x.id === group), on = people?.length ? people : membersOf(lib, g), [name, setName] = useState(''), [neu, setNeu] = useState(false), t = useToast();
  const flip = (id: string) => { const n = on.includes(id) ? on.filter(x => x !== id) : [...on, id], m = membersOf(lib, g); set({ group: group || undefined, people: !n.length || (g && n.length === m.length && m.every(x => n.includes(x))) ? undefined : n }); };
  const add = async () => { const n = name.trim(); if (!n) return; const old = personOf(lib, n), r = old ? null : await adm('POST', '/people', { name: n }); if (r && !r.ok) return t.show(errText(r)); await lib.reload(); setName(''); const id = old?.id ?? r!.data.id; if (!on.includes(id)) set({ group: group || undefined, people: [...on, id] }); };
  return <div className="field" role="group" aria-label={label}><span>{label}</span><select aria-label="Spielgruppe" value={g ? group : ''} onChange={e => (e.target.value === '+' ? setNeu(true) : set({ group: e.target.value || undefined, people: undefined }))}><option value="">Keine Gruppe</option>{lib.groups.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="+">Neue Gruppe anlegen …</option></select>
    {lib.people.length > 0 && <div className="chips who">{lib.people.map(p => <button key={p.id} type="button" aria-pressed={on.includes(p.id)} onClick={() => flip(p.id)}>{p.name}</button>)}</div>}
    <form className="inline" onSubmit={e => { e.preventDefault(); void add(); }}><input aria-label="Neue Person" value={name} maxLength={24} placeholder="Weitere Person" onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Hinzufügen</button></form>
    <small>{on.length ? 'Daran siehst du bei jeder Frage, ob sie neu ist oder schon jemand kennt.' : 'Ohne Auswahl wird nur gezeigt, ob eine Frage überhaupt schon gespielt wurde.'}</small>{neu && <GroupDialog onClose={() => setNeu(false)} onSaved={x => { setNeu(false); set({ group: x.id, people: undefined }); }} />}<Toast msg={t.msg} close={t.close} /></div>;
}
function GroupDialog({ g, onClose, onSaved }: { g?: Group; onClose: () => void; onSaved: (g: Group) => void }) {
  const lib = useLib(), [name, setName] = useState(g?.name ?? ''), [mem, setMem] = useState((g?.members ?? []).join('\n')), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const list = mem.split(/[\n,]/).map(x => x.trim()).filter(Boolean), low = list.map(x => x.toLowerCase()), flip = (n: string) => setMem((low.includes(n.toLowerCase()) ? list.filter(x => x.toLowerCase() !== n.toLowerCase()) : [...list, n]).join('\n'));
  const save = async () => { setBusy(true); const r = await adm(g ? 'PUT' : 'POST', g ? '/groups/' + g.id : '/groups', { name, members: list }); if (r.ok) await lib.reload(); setBusy(false); if (r.ok) onSaved(r.data); else setErr(errText(r)); };
  return <Dialog title={g ? 'Gruppe bearbeiten' : 'Neue Spielgruppe'} onClose={onClose} actions={<>{err && <span className="bad grow" role="alert">{err}</span>}<button className="btn primary" disabled={busy || !name.trim()} onClick={save}>Speichern</button></>}>
    <label className="field"><span>Name</span><input autoFocus value={name} maxLength={40} placeholder="z. B. Grafrather Freunde" onChange={e => setName(e.target.value)} /></label>
    {lib.people.length > 0 && <div className="field" role="group" aria-label="Personen"><span>Personen</span><div className="chips">{lib.people.map(p => <button type="button" key={p.id} aria-pressed={low.includes(p.name.toLowerCase())} onClick={() => flip(p.name)}>{p.name}</button>)}</div></div>}
    <label className="field"><span>Teilnehmer, einer je Zeile</span><textarea rows={4} value={mem} placeholder={'Anna\nBen'} onChange={e => setMem(e.target.value)} /><small>Neue Namen werden automatisch als Personen angelegt. Eine Person kann in mehreren Gruppen sein.</small></label></Dialog>;
}
export function Groups() {
  const lib = useLib(), [edit, setEdit] = useState<Group | 'new' | null>(null), { ask, node } = useConfirm();
  return <><div className="shead"><p className="grow mut">Gruppen sparen Zeit beim Planen. Was jemand kennt, wird je Person festgehalten.</p><button className="btn primary" onClick={() => setEdit('new')}><Icon n="plus" />Neue Gruppe</button></div>
    <div className="rows">{lib.groups.map(g => <div className="qrow" key={g.id}><button className="gmain" onClick={() => setEdit(g)}><b>{g.name}</b><small>{g.members.join(', ') || 'Noch keine Teilnehmer'}</small></button><small className="mut">{g.played.n ? `${plural(g.played.n, 'Frage', 'Fragen')} gespielt, zuletzt am ${fmtDate(g.played.last ?? 0)}` : 'noch nichts gespielt'}</small>
      <RowMenu><button onClick={() => setEdit(g)}>Bearbeiten</button><button className="danger" onClick={async () => { if (await ask({ title: `„${g.name}“ löschen?`, text: <p>Personen, Fragen und Abende bleiben erhalten, ebenso der Vermerk, wann gespielt wurde.</p>, confirmLabel: 'Löschen', danger: true })) { await adm('DELETE', '/groups/' + g.id); await lib.reload(); } }}>Löschen</button></RowMenu></div>)}</div>
    {!lib.groups.length && <Empty title="Noch keine Spielgruppe" text="Zum Beispiel eine für die Kickbase-Runde und eine für die Freunde." />}
    {edit && <GroupDialog g={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />}{node}</>;
}

export function People() {
  const lib = useLib(), [edit, setEdit] = useState<Person | 'new' | null>(null), [merge, setMerge] = useState<Person | null>(null), { ask, node } = useConfirm(), t = useToast();
  return <><div className="shead"><p className="grow mut">Jede Person gibt es einmal, auch wenn sie sich am Handy unterschiedlich nennt.</p><button className="btn primary" onClick={() => setEdit('new')}><Icon n="plus" />Neue Person</button></div>
    <div className="rows">{lib.people.map(p => <div className="qrow" key={p.id}><button className="gmain" onClick={() => setEdit(p)}><b>{p.name}</b><small>{[lib.groups.filter(g => membersOf(lib, g).includes(p.id)).map(g => g.name).join(', '), p.aliases.length ? `auch: ${p.aliases.join(', ')}` : ''].filter(Boolean).join(' · ') || 'in keiner Gruppe'}</small></button><small className="mut">{p.evenings ? `${plural(p.evenings, 'Abend', 'Abende')}, kennt ${plural(p.known, 'Frage', 'Fragen')}, zuletzt am ${fmtDate(p.last ?? 0)}` : 'noch nicht dabei gewesen'}</small>
      <RowMenu><button onClick={() => setEdit(p)}>Bearbeiten</button><button disabled={lib.people.length < 2} onClick={() => setMerge(p)}>Mit doppeltem Eintrag zusammenführen</button><button className="danger" disabled={p.evenings > 0} title={p.evenings ? 'Hat schon mitgespielt' : undefined} onClick={async () => { if (!(await ask({ title: `${p.name} löschen?`, text: <p>Die Person wird auch aus ihren Gruppen entfernt.</p>, confirmLabel: 'Löschen', danger: true }))) return; const r = await adm('DELETE', '/people/' + p.id); await lib.reload(); if (!r.ok) t.show(errText(r)); }}>Löschen</button></RowMenu></div>)}</div>
    {!lib.people.length && <Empty title="Noch keine Personen" text="Sie entstehen auch von selbst, wenn du bei einem gespielten Abend die Teilnehmer bestätigst." />}
    {edit && <PersonDialog p={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}{merge && <MergeDialog p={merge} onClose={() => setMerge(null)} done={x => { setMerge(null); t.show(x); }} />}{node}<Toast msg={t.msg} close={t.close} /></>;
}
function PersonDialog({ p, onClose }: { p?: Person; onClose: () => void }) {
  const lib = useLib(), [name, setName] = useState(p?.name ?? ''), [al, setAl] = useState((p?.aliases ?? []).join(', ')), [err, setErr] = useState('');
  const save = async () => { const r = await adm(p ? 'PUT' : 'POST', p ? '/people/' + p.id : '/people', { name, aliases: al.split(',').map(x => x.trim()).filter(Boolean) }); if (!r.ok) return setErr(errText(r)); await lib.reload(); onClose(); };
  return <Dialog title={p ? 'Person bearbeiten' : 'Neue Person'} onClose={onClose} actions={<>{err && <span className="bad grow" role="alert">{err}</span>}<button className="btn primary" disabled={!name.trim()} onClick={save}>Speichern</button></>}><label className="field"><span>Name</span><input autoFocus value={name} maxLength={24} onChange={e => setName(e.target.value)} /></label>{p && <label className="field"><span>Nennt sich am Handy auch</span><input value={al} placeholder="z. B. Lenchen, Lena S." onChange={e => setAl(e.target.value)} /><small>Mit Komma trennen. Unter diesen Namen wird die Person automatisch erkannt.</small></label>}</Dialog>;
}
function MergeDialog({ p, onClose, done }: { p: Person; onClose: () => void; done: (t: string) => void }) {
  const lib = useLib(), [other, setOther] = useState(''), [err, setErr] = useState(''), o = lib.people.find(x => x.id === other);
  return <Dialog title={`Doppelten Eintrag von ${p.name} auflösen`} onClose={onClose} actions={<>{err && <span className="bad grow" role="alert">{err}</span>}<button className="btn primary" disabled={!o} onClick={async () => { const r = await adm('POST', `/people/${p.id}/merge`, { from: other }); if (!r.ok) return setErr(errText(r)); await lib.reload(); done(`Zusammengeführt. Alles von ${o!.name} gehört jetzt zu ${p.name}.`); }}>Zusammenführen</button></>}>
    <label className="field"><span>Welcher Eintrag ist dieselbe Person?</span><select value={other} onChange={e => setOther(e.target.value)}><option value="">Bitte wählen</option>{lib.people.filter(x => x.id !== p.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{o && <p>{p.name} bleibt. Abende, Gruppen und bekannte Fragen von {o.name} gehen auf {p.name} über, und {o.name} bleibt als weiterer Name gespeichert. Das lässt sich nicht rückgängig machen.</p>}</Dialog>;
}
