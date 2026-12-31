// Einstellungen: Fernseher, Sicherung und Übernahme, Bilder für Glitch, Spielrunden, Hilfe.
import { useState } from 'react';
import type { Scene } from '../../../shared/scenes';
import { Icon } from '../ui/Icon';
import { adm, download, errText } from './api';
import { Groups } from './Groups';
import { QuestionPicker } from './Evening';
import { answerOf, modeOfCat, textOf, useLib, type Cat } from './lib';
import { SceneBuilder, ScenePair } from './SceneBuilder';
import { Sortable } from './Sortable';
import { UpdateBar, type useUpdate } from './Update';
import { Badge, Dialog, Empty, GameIcon, gameLabel, PageHead, plural, RowMenu, SearchBox, Toast, useConfirm, useToast } from './ui';

type Tab = 'general' | 'groups' | 'backup' | 'scenes' | 'rounds';
const TABS: [Tab, string][] = [['general', 'Allgemein'], ['groups', 'Spielgruppen'], ['backup', 'Sicherung'], ['scenes', 'Bilder für Glitch'], ['rounds', 'Spielrunden']];
export function Settings({ u, onHelp, onOut }: { u: ReturnType<typeof useUpdate>; onHelp: () => void; onOut: () => void }) {
  const [tab, setTab] = useState<Tab>('general'), lib = useLib();
  return <div className="page"><div className="pbody"><PageHead title="Einstellungen" /><div className="tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'general' && <div className="narrow">{!lib.online && <section><h2>Fernseher</h2><p>Bildgröße und Rand einstellen, Testbild zeigen und nachlesen, wie der Laptop an den Fernseher kommt.</p><a className="btn" href="/tv"><Icon n="tv" />Fernseher einrichten</a></section>}
      <section><h2>Mitgelieferte Inhalte</h2><UpdateBar u={u} always /></section><section><h2>Hilfe</h2><p>Der Weg vom leeren Laptop bis zur laufenden Show auf einer Seite.</p><button className="btn" onClick={onHelp}><Icon n="help" />Erste Schritte</button></section>
      <section><h2>Anmeldung</h2><p>{lib.online ? 'Das Passwort steht als Variable ADMIN_PASSWORD im Vercel-Projekt.' : 'Passwort vergessen? Im Programmordner JANIQUIZITION-PASSWORT-ZURUECKSETZEN.bat doppelklicken. Fragen und Abende bleiben erhalten.'}</p><button className="btn" onClick={onOut}>Abmelden</button></section></div>}
    {tab === 'groups' && <Groups />}{tab === 'backup' && <Backup reloadUpdate={u.reload} />}{tab === 'scenes' && <Scenes />}{tab === 'rounds' && <Rounds />}</div></div>;
}

function Backup({ reloadUpdate }: { reloadUpdate: () => void }) {
  const lib = useLib(), [mode, setMode] = useState('rename'), [err, setErr] = useState(''), [file, setFile] = useState<any>(null), [name, setName] = useState(''), [rep, setRep] = useState<any>(null), [busy, setBusy] = useState(false), t = useToast();
  const exp = async () => { setErr(''); const r = await adm('GET', '/export?scope=all'); if (r.ok) { download(`JANIQUIZITION-Inhalte-${new Date().toISOString().slice(0, 10)}.json`, r.data); t.show('Sicherung gespeichert. Du findest sie im Ordner Downloads.'); } else setErr(errText(r)); };
  const full = async () => { setErr(''); try { const r = await fetch('/api/admin/backup', { credentials: 'same-origin' }); if (!r.ok) return setErr('Die Sicherung hat nicht geklappt.'); const n = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'JANIQUIZITION-VOLLBACKUP-VERTRAULICH.db', a = document.createElement('a'), url = URL.createObjectURL(await r.blob()); a.href = url; a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000); } catch { setErr('Die Sicherung hat nicht geklappt.'); } };
  const send = async (d: any, dryRun: boolean, m = mode) => { setBusy(true); setErr(''); const r = await adm('POST', '/import', { data: d, onConflict: m, dryRun, publish: true }); setBusy(false); if (!r.ok) return setErr(errText(r)); setRep(r.data); if (!dryRun) { await lib.reload(); reloadUpdate(); } };
  const read = async (f: File) => { setRep(null); setFile(null); setName(f.name); setErr(''); let d: any; try { d = JSON.parse(await f.text()); } catch { return setErr('Diese Datei lässt sich nicht lesen.'); } if (d?.format !== 'outplay-content') return setErr('Das ist keine JANIQUIZITION-Datei. Du brauchst eine .json-Datei aus „Alles sichern“ oder „Als Datei speichern“.'); setFile(d); await send(d, true); };
  const n = (k: string) => rep?.[k]?.created + rep?.[k]?.renamed + rep?.[k]?.overwritten, same = rep ? rep.questions.identical + rep.questions.skipped : 0, bad = rep?.packResults?.filter((p: any) => p.errors.length) ?? [];
  return <div className="narrow"><section><h2>Inhalte sichern</h2><p>Alle Fragen, Bilder, Töne, Spieleabende, Spielgruppen und die Fragenhistorie in einer Datei, zum Aufbewahren oder für einen anderen Laptop.</p><button className="btn primary" onClick={exp}><Icon n="down" />Alles sichern</button></section>
    <section><h2>Datei einlesen</h2><p>Zum Beispiel einen Abend, den du online vorbereitet oder von Freunden bekommen hast.</p><input type="file" accept="application/json,.json" aria-label="Datei auswählen" onChange={e => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
      {busy && <p className="mut">Moment …</p>}{err && <p className="bad" role="alert">{err}</p>}
      {rep && <div className="note stack"><b>{rep.dryRun ? name : 'Eingelesen'}</b><span>{[plural(n('questions'), 'neue Frage', 'neue Fragen'), plural(n('packs'), 'neuer Spieleabend', 'neue Spieleabende')].join(', ')}{same ? `, ${same} schon vorhanden` : ''}</span>{rep.packResults.map((p: any) => <span key={p.id}>„{p.name}“{p.errors.length ? `: ${p.errors[0]}` : rep.dryRun ? '' : ' ist spielbereit.'}</span>)}{rep.errors.map((x: string) => <span className="bad" key={x}>{x}</span>)}
        {rep.dryRun && <button className="btn primary" disabled={busy} onClick={() => void send(file, false)}>Einlesen</button>}{bad.length > 0 && <small>Unvollständige Abende kannst du danach unter Meine Spieleabende ergänzen.</small>}</div>}
      <details className="more"><summary>Wenn es etwas schon gibt</summary><select aria-label="Bei gleichen Inhalten" value={mode} onChange={e => { setMode(e.target.value); if (file) void send(file, true, e.target.value); }}><option value="rename">Als Kopie einlesen, nichts überschreiben</option><option value="skip">Vorhandenes behalten</option><option value="overwrite">Vorhandenes überschreiben</option></select></details></section>
    <section><h2>Komplette Datenbank</h2><p>Enthält zusätzlich Zugangsdaten{lib.online ? '' : ' und alle Spielstände'}. Bitte nicht weitergeben.{!lib.online && ' Der Laptop sichert sie ohnehin alle zehn Minuten im Ordner data/backups.'}</p><button className="btn" onClick={full}>Datenbank sichern</button></section><Toast msg={t.msg} /></div>;
}

function Scenes() {
  const lib = useLib(), [edit, setEdit] = useState<{ id?: string; tpl?: any } | null>(null), [view, setView] = useState<Scene | null>(null), t = useToast(), { ask, node } = useConfirm();
  return <><div className="shead"><p className="grow">Die Bilder, in denen sich etwas verändert.</p><button className="btn primary" onClick={() => setEdit({})}><Icon n="plus" />Neues Bild</button></div>
    <div className="scgrid">{lib.scenes.map(s => <button key={s.id} className="scard" onClick={() => setView(s)}><ScenePair scene={s} /><b>{s.title}</b>{!s.builtin && <Badge kind="info">Eigenes Bild</Badge>}</button>)}</div>
    {view && <Dialog title={view.title} wide onClose={() => setView(null)} actions={view.builtin ? undefined : <><button className="btn danger" onClick={async () => { if (!(await ask({ title: 'Bild löschen?', text: <p>Fragen mit diesem Bild sind danach unvollständig.</p>, confirmLabel: 'Löschen', danger: true }))) return; const r = await adm('DELETE', '/scenes/' + view.id); setView(null); await lib.reload(); if (!r.ok) t.show(errText(r)); }}>Löschen</button><button className="btn primary" onClick={() => { setEdit({ id: view.id, tpl: (view as any).template }); setView(null); }}>Bearbeiten</button></>}><ScenePair scene={view} />{view.builtin && <p className="mut">Mitgelieferte Bilder lassen sich nicht ändern.</p>}</Dialog>}
    {edit && <SceneBuilder initial={edit.tpl} sceneId={edit.id} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await lib.reload(); t.show('Bild gespeichert.'); }} />}{node}<Toast msg={t.msg} /></>;
}

/** Alle Spielrunden über alle Abende hinweg – zum Aufräumen und für ältere Abende mit Kategorienwand. */
function Rounds() {
  const lib = useLib(), [q, setQ] = useState(''), [edit, setEdit] = useState<Cat | null>(null), t = useToast(), { ask, node } = useConfirm(), list = lib.cats.filter(c => !q || c.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.title.localeCompare(b.title, 'de')), idle = lib.cats.filter(c => !c.usedInPacks.length);
  const del = async (cs: Cat[]) => { for (const c of cs) { const r = await adm('DELETE', '/categories/' + c.id); if (!r.ok) { t.show(errText(r)); break; } } await lib.reload(); };
  return <><p className="mut">Spielrunden entstehen automatisch, wenn du ein Spiel zu einem Abend hinzufügst. Hier kannst du aufräumen.</p><div className="filters"><SearchBox value={q} onChange={setQ} placeholder="Spielrunde suchen" />{idle.length > 0 && <button className="btn" onClick={async () => { if (await ask({ title: `${plural(idle.length, 'unbenutzte Spielrunde', 'unbenutzte Spielrunden')} löschen?`, text: <p>Die Fragen darin bleiben in der Bibliothek.</p>, confirmLabel: 'Löschen', danger: true })) await del(idle); }}>{plural(idle.length, 'unbenutzte', 'unbenutzte')} löschen</button>}</div>
    <div className="rows">{list.map(c => <div className="qrow" key={c.id}><GameIcon mode={modeOfCat(c)} size={36} /><button className="gmain" onClick={() => setEdit(c)}><b>{c.title}</b><small>{plural(c.taskIds.length, 'Frage', 'Fragen')}{c.usedInPacks.length ? ` in ${c.usedInPacks.map(p => `„${p.name}“`).join(', ')}` : ', unbenutzt'}</small></button><RowMenu><button onClick={() => setEdit(c)}>Bearbeiten</button>{!c.usedInPacks.length && <button className="danger" onClick={() => void del([c])}>Löschen</button>}</RowMenu></div>)}</div>{!list.length && <Empty title="Nichts gefunden" />}
    {edit && <RoundEditor cat={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await lib.reload(); t.show('Spielrunde gespeichert.'); }} />}{node}<Toast msg={t.msg} /></>;
}
function RoundEditor({ cat, onClose, onSaved }: { cat: Cat; onClose: () => void; onSaved: () => void }) {
  const lib = useLib(), [c, setC] = useState(cat), [pick, setPick] = useState(false), [err, setErr] = useState(''), qs = c.taskIds.flatMap(i => lib.qById.get(i) ?? []), m = modeOfCat(c), others = c.usedInPacks.length > 1;
  const save = async () => { const r = await adm('PUT', '/categories/' + c.id, { ...c, ifUpdated: cat.updated }); if (r.ok) onSaved(); else setErr(errText(r)); };
  return <Dialog title="Spielrunde bearbeiten" wide onClose={onClose} actions={<>{err && <span className="bad grow">{err}</span>}<button className="btn plain" onClick={() => setPick(true)}><Icon n="plus" />Fragen</button><button className="btn primary" onClick={save}>Speichern</button></>}>
    {others && <p className="note">Wird in {c.usedInPacks.length} Abenden verwendet. Änderungen gelten für alle.</p>}<label className="field"><span>Name auf dem Fernseher</span><input value={c.title} maxLength={40} onChange={e => setC({ ...c, title: e.target.value })} /></label>
    <Sortable items={qs} keyOf={q => q.id} label="Frage" onMove={(f, t) => { const a = c.taskIds.slice(), [x] = a.splice(f, 1); a.splice(t, 0, x); setC({ ...c, taskIds: a }); }} render={(q, h) => <div className="qrow">{h}<span className="gmain"><b>{textOf(q.task)}</b><small>{c.kind === 'final' ? gameLabel(q.mode) + ': ' : ''}{answerOf(q.task)}</small></span><button className="iconbtn" aria-label="Entfernen" onClick={() => setC({ ...c, taskIds: c.taskIds.filter(i => i !== q.id) })}><Icon n="x" /></button></div>} />
    {pick && <QuestionPicker mode={c.kind === 'final' ? null : m} exclude={qs} single={false} onClose={() => setPick(false)} onNew={() => setPick(false)} onPick={ids => { setPick(false); setC({ ...c, taskIds: [...c.taskIds, ...ids] }); }} />}</Dialog>;
}
