// Startseite, eigene Spieleabende und das Anlegen eines neuen Abends (Schnellstart, Vorlage, leer).
import { useMemo, useState } from 'react';
import type { Mode, ShowStep } from '../../../shared/types';
import { MIN_PLAYERS, PLAN_MODES, planEvening, spanText, stock, TOPIC_GROUPS, topicGroup } from '../../../shared/plan';
import { Icon } from '../ui/Icon';
import { adm, download, errText } from './api';
import { blocked, summary, todoOf, useLib, type Pack, type Todo } from './lib';
import { familiar, whoOf, WhoPicker } from './Groups';
import { UpdateBar, type useUpdate } from './Update';
import { Badge, Empty, fmtDate, GameIcon, gameLabel, PageHead, plural, RowMenu, SearchBox, Seg, Switch, Toast, useConfirm, useToast } from './ui';
import { createRound, withBoards, setFill } from './useEvening';

export type Page = 'start' | 'new' | 'mine' | 'questions' | 'played' | 'settings';
export interface Nav { go: (p: Page) => void; edit: (id: string, step?: number) => void; start: (id: string) => void }

/** Zuletzt benutzte zuerst; mitgelieferte und eigene Abende sind gleichwertig. */
const minute = (p: Pack) => Math.floor(p.updated / 6e4), byDate = (a: Pack, b: Pack) => minute(b) - minute(a) || Number(b.id === 'show-4z') - Number(a.id === 'show-4z') || b.updated - a.updated;
export async function transfer(id: string, name: string) { const r = await adm('GET', `/export?scope=pack:${id}`); if (r.ok) download(`JANIQUIZITION-${name.replace(/[^\wäöüÄÖÜß-]+/g, '-').slice(0, 40)}.json`, r.data); return r; }

function Strip({ p, max = 9 }: { p: Pack; max?: number }) { const lib = useLib(), s = summary(p, lib); return <span className="strip">{s.rounds.slice(0, max).map(r => <span key={r.id} title={r.cat?.title}><GameIcon mode={r.k === 'final' && r.mode !== 'vote' ? 'final' : r.mode} size={34} /></span>)}{s.rounds.length > max && <small>+{s.rounds.length - max}</small>}</span>; }
const Line = ({ p }: { p: Pack }) => { const s = summary(p, useLib()); return <>{s.rounds.length ? `${plural(s.rounds.length, 'Spiel', 'Spiele')}, ungefähr ${spanText(s.minutes)} Minuten` : 'Kategorienwand'}</>; };

/** Offene Punkte eines Abends, dieselbe Prüfung wie im Editor. */
function useTodo() { const lib = useLib(); return (p: Pack): Todo | null => (p.template ? null : todoOf(p, summary(p, lib).rounds)[0] ?? (blocked.has(p.id) ? { t: blocked.get(p.id)!, step: 3 } : null)); }

export function Start({ nav, u }: { nav: Nav; u: ReturnType<typeof useUpdate> }) {
  const lib = useLib(), todo = useTodo(), list = lib.packs.filter(p => p.status === 'published' && !p.template && !todo(p)).sort(byDate), last = (() => { try { return localStorage.getItem('adm.last'); } catch { return null; } })(), main = list.find(p => p.id === last) ?? list[0], draft = lib.packs.filter(p => p.status !== 'archived' && todo(p)).sort(byDate)[0], open = draft && todo(draft);
  return <div className="page"><div className="pbody"><UpdateBar u={u} />
    <h1 className="hello">Was spielt ihr heute?</h1>
    {main ? <section className="feature"><div><h2>{main.name}</h2><p><Line p={main} /></p><Strip p={main} /></div><div className="fact"><button className="btn primary huge" onClick={() => nav.start(main.id)}><Icon n={lib.online ? 'down' : 'play'} />{lib.online ? 'Für den Laptop herunterladen' : 'Spieleabend starten'}</button><button className="btn" onClick={() => nav.edit(main.id, 3)}>Ansehen und ändern</button></div></section>
      : lib.ready && <Empty title="Noch kein spielbarer Abend" text="Der Schnellstart stellt in wenigen Sekunden einen zusammen."><button className="btn primary" onClick={() => nav.go('new')}>Spieleabend erstellen</button></Empty>}
    {draft && open && <p className="cont">„{draft.name}“ ist noch nicht fertig: {open.t} <button className="link" onClick={() => nav.edit(draft.id, open.step)}>Dorthin</button></p>}
    {list.length > 1 && <section><h2>Andere Abende</h2><div className="rows">{list.filter(p => p !== main).slice(0, 5).map(p => <div className="erow" key={p.id}><button className="gmain" onClick={() => nav.edit(p.id, 3)}><b>{p.name}</b><small><Line p={p} /></small></button><Strip p={p} max={6} /><button className="btn" onClick={() => nav.start(p.id)}>{lib.online ? 'Herunterladen' : 'Starten'}</button></div>)}</div></section>}
    {!lib.online && <p className="cont"><Icon n="tv" /> Bild am Fernseher noch nicht eingestellt? <a href="/tv">Fernseher einrichten</a></p>}
    {lib.online && <p className="mut">Hier online bereitest du nur vor. Gespielt wird auf dem Laptop: Datei herunterladen und dort unter Einstellungen, Sicherung, einlesen.</p>}
  </div></div>;
}

export function Mine({ nav }: { nav: Nav }) {
  const lib = useLib(), todo = useTodo(), [q, setQ] = useState(''), t = useToast(), { ask, node } = useConfirm(), run = async (r: Promise<any>, ok: string) => { const x = await r; await lib.reload(); t.show(x.ok ? ok : errText(x)); return x; };
  const list = lib.packs.filter(p => p.status !== 'archived' && (!q || p.name.toLowerCase().includes(q.toLowerCase()))).sort(byDate);
  return <div className="page"><div className="pbody"><PageHead title="Meine Spieleabende"><button className="btn primary" onClick={() => nav.go('new')}><Icon n="plus" />Neuer Spieleabend</button></PageHead>
    {lib.packs.length > 6 && <div className="filters"><SearchBox value={q} onChange={setQ} placeholder="Spieleabend suchen" /></div>}
    <div className="rows">{list.map(p => { const x = todo(p); return <div className="erow" key={p.id}><button className="gmain" onClick={() => nav.edit(p.id, x?.step ?? 3)}><b>{p.name}</b><small><Line p={p} />, geändert am {fmtDate(p.updated)}</small>{x && <small className="bad">Es fehlt noch etwas: {x.t}</small>}</button>{p.template ? <Badge kind="info">Vorlage</Badge> : x && <Badge kind="warn">noch nicht fertig</Badge>}<Strip p={p} max={7} />
      <button className="btn hide-s" onClick={() => nav.edit(p.id, 1)}>Bearbeiten</button>{!x && !p.template && <button className="btn" onClick={() => nav.start(p.id)}>{lib.online ? 'Herunterladen' : 'Starten'}</button>}
      <RowMenu><button onClick={() => nav.edit(p.id, 1)}>Bearbeiten</button><button onClick={async () => { const x = await run(adm('POST', `/packs/${p.id}/duplicate`), 'Kopie angelegt. Das Original bleibt unverändert.'); if (x.ok) nav.edit(x.data.id, 0); }}>Kopieren und anpassen</button><button onClick={async () => { const x = await transfer(p.id, p.name); if (!x.ok) t.show(errText(x)); }}>Als Datei speichern</button>
        {p.versions > 0 ? <button onClick={async () => { const x = await run(adm('POST', `/packs/${p.id}/status`, { status: 'archived' }), ''); if (x.ok) t.show(`„${p.name}“ ist im Archiv.`, { label: 'Rückgängig', run: () => void run(adm('POST', `/packs/${p.id}/status`, { status: 'published' }), 'Wieder da.') }); }}>Ins Archiv</button>
          : <button className="danger" onClick={async () => { if (await ask({ title: `„${p.name}“ löschen?`, text: <p>Die Fragen bleiben in der Bibliothek.</p>, confirmLabel: 'Löschen', danger: true })) void run(adm('DELETE', '/packs/' + p.id), 'Gelöscht.'); }}>Löschen</button>}</RowMenu></div>; })}</div>
    {lib.ready && !list.length && <Empty title={q ? 'Nichts gefunden' : 'Noch keine Spieleabende'} text={q ? 'Versuch es mit einem anderen Namen.' : 'Der Schnellstart stellt in wenigen Sekunden einen zusammen.'} />}
    {lib.packs.some(p => p.status === 'archived') && <details className="more"><summary>Archiv</summary><div className="rows">{lib.packs.filter(p => p.status === 'archived').sort(byDate).map(p => <div className="erow" key={p.id}><span className="gmain"><b>{p.name}</b><small><Line p={p} /></small></span><button className="btn" onClick={() => void run(adm('POST', `/packs/${p.id}/status`, { status: 'published' }), `„${p.name}“ ist wieder da.`)}>Zurückholen</button></div>)}</div></details>}
    {node}<Toast msg={t.msg} close={t.close} /></div></div>;
}

interface Quick { minutes: number; players: number; teams: number; topics: string[]; off: Mode[]; practice: boolean; group: string; people?: string[] }
const DEF: Quick = { minutes: 60, players: 4, teams: 0, topics: [], off: [], practice: false, group: '' };
export function Create({ nav }: { nav: Nav }) {
  const lib = useLib(), [o, setO] = useState<Quick>(() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('adm.quick') ?? '{}') }; } catch { return DEF; } }), [seed, setSeed] = useState(() => Date.now() % 1e6), [name, setName] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = (p: Partial<Quick>) => setO(x => { const n = { ...x, ...p }; try { localStorage.setItem('adm.quick', JSON.stringify(n)); } catch { /* */ } return n; });
  const [way, setWay] = useState<'quick' | 'tpl' | 'own'>('quick'), grp = lib.groups.find(g => g.id === o.group), who = whoOf(lib, o.group, o.people?.length ? o.people : undefined), people = who && o.people?.length ? who.ids : undefined;
  const plan = useMemo(() => planEvening(lib.qs, { ...o, exclude: o.off, seed, known: q => { const x = lib.qById.get(q.id); return !!x && (who ? familiar(x, who, lib).level !== 'none' : x.plays.length > 0); } }, gameLabel), [lib.qs, lib.people, lib.groups, o, seed]), have = useMemo(() => stock(lib.qs, o.topics).main, [lib.qs, o.topics]), groups = useMemo(() => TOPIC_GROUPS.filter(g => lib.qs.some(q => !q.archived && topicGroup(q.topic) === g)), [lib.qs]);
  const fallback = `Spieleabend ${new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`, tpl = lib.packs.filter(p => p.status !== 'archived' && p.show?.length).sort((a, b) => Number(!!b.template) - Number(!!a.template) || byDate(a, b));
  const make = async (rounds: typeof plan.rounds, start: boolean) => {
    setBusy(true); setErr(''); const show: ShowStep[] = [];
    for (const r of rounds) { const c = await createRound(r.mode, r.final ? 'final' : 'tile', r.ids); if (!c.ok) { setBusy(false); return setErr(errText(c)); } show.push({ k: r.final ? 'final' : 'round', cat: c.data.id }); }
    const p = await adm('POST', '/packs', { name: name.trim() || fallback, description: '', group: grp?.id, people, show: withBoards(show, 'each'), rules: { boardEveryRound: true, boardTitle: 'Zwischenstand', startCredit: 0, tasksPerMode: 12, allIn: true, teams: o.teams } }); if (!p.ok) { setBusy(false); return setErr(errText(p)); }
    if (!rounds.length) setFill(p.data.id, false); if (rounds.length) await adm('POST', `/packs/${p.data.id}/sync`); await lib.reload(); setBusy(false); if (start) nav.start(p.data.id); else nav.edit(p.data.id, rounds.length ? 3 : 1);
  };
  const copy = async (p: Pack) => { setBusy(true); const d = await adm('POST', `/packs/${p.id}/duplicate`, { name: name.trim() || (p.template ? fallback : ''), group: grp?.id ?? '', people: people ?? [] }); await lib.reload(); setBusy(false); if (d.ok) nav.edit(d.data.id, 3); else setErr(errText(d)); };
  const flip = <T,>(a: T[], x: T) => (a.includes(x) ? a.filter(y => y !== x) : [...a, x]);
  const WAYS = [['quick', 'wand', 'Schnellstart', 'Ein fertiger Abend aus deinen Fragen, passend zu Zeit und Spielern.'], ['tpl', 'copy', 'Vorlage', 'Einen vorhandenen Abend kopieren und anpassen.'], ['own', 'list', 'Individuell', 'Leer beginnen und Spiele und Fragen selbst auswählen.']] as const;
  return <div className="page"><div className="pbody"><PageHead title="Spieleabend erstellen" />
    <div className="fmts ways" role="radiogroup" aria-label="Wie möchtest du beginnen?">{WAYS.map(([k, i, t, d]) => <button key={k} type="button" role="radio" aria-checked={way === k} onClick={() => setWay(k)}><Icon n={i} /><b>{t}</b><small>{d}</small></button>)}</div>
    <div className="two nameline"><label className="field"><span>Name des Spieleabends</span><input value={name} maxLength={60} placeholder={fallback} onChange={e => setName(e.target.value)} /></label><WhoPicker group={o.group} people={o.people} set={v => { const n = v.people?.length || lib.groups.find(g => g.id === v.group)?.members.length; set({ group: v.group ?? '', people: v.people, ...(n && n >= 2 && n <= 8 ? { players: n } : {}) }); }} /></div>
    {way === 'quick' && <div className="cols make"><section>
      <Seg label="Wie lange?" v={o.minutes} set={minutes => set({ minutes })} o={[30, 45, 60, 90, 120].map(m => ({ id: m, t: m < 90 ? `${m} min` : m === 90 ? '1½ Std.' : '2 Std.' }))} />
      <Seg label="Wie viele Spieler?" v={o.players} set={players => set({ players, teams: o.teams > players / 2 ? 0 : o.teams })} o={[2, 3, 4, 5, 6, 7, 8].map(n => ({ id: n, t: String(n) }))} />
      <Seg label="Wertung" v={o.teams} set={teams => set({ teams })} o={[{ id: 0, t: 'Jeder für sich' }, ...[2, 3, 4].map(n => ({ id: n, t: `${n} Teams`, off: o.players < n * 2 }))]} />
      <div className="field" role="group" aria-label="Themen"><span>Themen</span><div className="chips"><button aria-pressed={!o.topics.length} onClick={() => set({ topics: [] })}>Alles gemischt</button>{groups.map(g => <button key={g} aria-pressed={o.topics.includes(g)} onClick={() => set({ topics: flip(o.topics, g) })}>{g}</button>)}</div></div>
      <details className="more"><summary>Spiele weglassen{o.off.length ? ` (${o.off.length})` : ''}</summary><div className="chips off">{PLAN_MODES.map(m => { const few = !(have.get(m)?.length), small = o.players < (MIN_PLAYERS[m] ?? 0); return <button key={m} aria-pressed={!o.off.includes(m) && !few && !small} disabled={few || small} title={few ? 'Keine Fragen vorhanden' : small ? 'Erst ab drei Spielern' : undefined} onClick={() => set({ off: flip(o.off, m) })}><Icon n={m} />{gameLabel(m)}</button>; })}</div></details>
      <Switch on={o.practice} set={practice => set({ practice })} t="Mit Proberunden" s="Neue Spiele werden erst einmal ohne Punkte ausprobiert." /></section>
    <section className="planbox"><div className="shead"><h2>So könnte es laufen</h2><button className="btn" disabled={!plan.rounds.length} onClick={() => setSeed(seed + 1)}><Icon n="dice" />Neu mischen</button></div>
      <ol className="run">{plan.rounds.map((r, i) => <li key={r.mode}><div><span className="gno">{r.final ? '' : i + 1}</span><GameIcon mode={r.final && r.mode !== 'vote' ? 'final' : r.mode} size={34} /><span><b>{gameLabel(r.mode)}</b><small>{r.final ? 'Abschluss, ' : ''}{plural(r.ids.length, 'Frage', 'Fragen')}</small></span><small>{r.minutes} min</small></div></li>)}</ol>
      {plan.minutes > 0 && <p>Zusammen etwa <b>{plan.minutes} Minuten</b>, mit Begrüßung, Zwischenständen und Siegerehrung.</p>}{plan.notes.map(n => <p className="mut" key={n}>{n}</p>)}</section></div>}
    {way === 'tpl' && <section><div className="tgrid">{tpl.map(p => <div key={p.id} className="tcard"><b>{p.name}</b>{p.template && <Badge kind="info">Vorlage</Badge>}<small><Line p={p} /></small><Strip p={p} max={7} /><button className="btn" disabled={busy} onClick={() => void copy(p)}>Kopieren und anpassen</button></div>)}</div>{!tpl.length && <Empty title="Noch keine Vorlage" text="In der Übersicht eines Abends kannst du ihn als Vorlage speichern." />}</section>}
    {way === 'own' && <p className="mut">Als Nächstes wählst du die Spiele aus, danach die Fragen.</p>}</div>
    <footer className="ffoot make">{err ? <span className="bad grow" role="alert">{err}</span> : <span className="grow">{way === 'tpl' ? 'Das Original bleibt immer unverändert.' : ''}</span>}{way === 'quick' ? <button className="btn primary" disabled={busy || !plan.rounds.length} onClick={() => void make(plan.rounds, false)}>{busy ? 'Wird erstellt …' : 'Abend erstellen'}</button> : way === 'own' && <button className="btn primary" disabled={busy} onClick={() => void make([], false)}>{busy ? 'Moment …' : 'Leer beginnen'}</button>}</footer></div>;
}
