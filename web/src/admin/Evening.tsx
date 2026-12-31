// Spieleabend bearbeiten in vier Schritten: Grundlagen, Spiele, Fragen, Übersicht. Jeder Schritt ist jederzeit erreichbar.
import { useEffect, useMemo, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { BUZZER_MODES, DEFAULT_BUZZER } from '../../../shared/validate';
import { PLAN_MODES, roundSecs, signature } from '../../../shared/plan';
import { Icon } from '../ui/Icon';
import { FORMATS } from '../host/Login';
import { adm, errText } from './api';
import { answerOf, bySource, played, SourceFilter, textOf, useLib, type Order, type Q, type Source } from './lib';
import { GameGrid, GamePicker, QuestionEditor, targetOf, type EditTarget } from './QuestionEditor';
import { BULK, BulkImport } from './Bulk';
import { Preview, type PreviewItem } from './Preview';
import { Sortable } from './Sortable';
import { Dialog, Empty, fmtDate, GameIcon, gameLabel, plural, RowMenu, SearchBox, Seg, Switch, Toast, useConfirm, useToast } from './ui';
import { getFill, setFill, useEvening, type Evening as Ev, type SaveState } from './useEvening';

const STEPS = ['Grundlagen', 'Spiele', 'Fragen', 'Übersicht'];
const STATE: Record<SaveState, string> = { saved: 'Gespeichert', dirty: 'Wird gespeichert …', saving: 'Wird gespeichert …', error: 'Nicht gespeichert', conflict: 'Nicht gespeichert' };

export function EveningEditor({ id, step: first = 0, onClose, onStart, onOpen }: { id: string; step?: number; onClose: () => void; onStart: (id: string) => void; onOpen: (id: string, step: number) => void }) {
  const lib = useLib(), e = useEvening(id), [step, setStep] = useState(first), [cat, setCat] = useState<string | null>(null), [busy, setBusy] = useState(false), t = useToast();
  const go = (s: number, c?: string) => { if (c) setCat(c); setStep(s); history.replaceState(null, '', `#abend/${encodeURIComponent(id)}/${s + 1}`); document.querySelector('.ebody')?.scrollTo({ top: 0 }); };
  const leave = async () => { if (await e.flush()) onClose(); };
  const start = async () => { setBusy(true); const ok = await e.sync(); setBusy(false); if (ok) onStart(id); else t.show('Der Abend ist noch nicht spielbar. Die offenen Punkte stehen in der Übersicht.'); };
  const p = e.p, ready = e.problems.length === 0;
  return <div className="page eve">
    <header className="ehead"><button className="iconbtn" aria-label="Zurück zu Meine Spieleabende" onClick={leave}><Icon n="back" /></button><div><h1>{p.name || 'Ohne Namen'}</h1><p>{plural(e.view.rounds.length, 'Spiel', 'Spiele')}, etwa {e.view.minutes} Minuten</p></div>
      <nav className="steps" aria-label="Schritte">{STEPS.map((s, i) => <button key={s} aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}><b>{i + 1}</b><span>{s}</span>{e.problems.some(x => x.step === i) && <i title="Hier fehlt noch etwas" />}</button>)}</nav></header>
    <div className="ebody">
      {e.recover && <div className="note"><span>Vom {new Date(e.recover.ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} gibt es noch nicht gespeicherte Änderungen.</span><button className="btn" onClick={e.restore}>Wiederherstellen</button><button className="btn plain" onClick={e.dropRecover}>Verwerfen</button></div>}
      {e.status === 'conflict' && <div className="note warn" role="alert"><span>Dieser Abend wurde inzwischen in einem anderen Fenster geändert. Damit nichts verloren geht, wird hier nicht weiter gespeichert.</span><button className="btn" onClick={async () => { const n = await e.copyMine(); if (n) onOpen(n, step); }}>Meine Fassung als Kopie behalten</button><button className="btn plain" onClick={e.takeTheirs}>Andere Fassung laden</button></div>}
      {e.status === 'error' && <div className="note warn" role="alert"><span>Speichern hat nicht geklappt: {e.err}. Deine Änderungen bleiben hier erhalten, es wird erneut versucht.</span><button className="btn" onClick={() => void e.flush()}>Jetzt versuchen</button></div>}
      {!p.show?.length && p.categoryIds.length > 0 ? <Classic /> : step === 0 ? <Basics e={e} /> : step === 1 ? <Games e={e} say={t.show} onQuestions={c => go(2, c)} /> : step === 2 ? <Questions e={e} cat={cat} setCat={setCat} say={t.show} toGames={() => go(1)} /> : <Overview e={e} go={go} say={t.show} />}
    </div>
    <footer className="ffoot"><button className="btn plain" onClick={() => (step ? go(step - 1) : leave())}>{step ? 'Zurück' : 'Schließen'}</button><span className={`grow save ${e.status}`} role="status">{STATE[e.status]}</span>
      {step < 3 ? <button className="btn primary" onClick={() => go(step + 1)}>Weiter: {STEPS[step + 1]}</button> : lib.online ? <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); if (await e.sync()) onStart(id); setBusy(false); }}>Für den Laptop herunterladen</button> : <><button className="btn" disabled={busy} onClick={() => void leave()}>Speichern & schließen</button><button className="btn primary" disabled={!ready || busy} onClick={start}><Icon n="play" />{busy ? 'Moment …' : 'Spieleabend starten'}</button></>}</footer>
    <Toast msg={t.msg} close={t.close} />
  </div>;
}
function Classic() { return <Empty title="Älterer Spieleabend mit Kategorienwand" text="Dieser Abend stammt aus einer früheren Version und hat keinen festen Ablauf. Er bleibt spielbar. Seine Runden findest du unter Einstellungen, Spielrunden." />; }

/* ---------------------------------------------------------------- 1 Grundlagen */
function Basics({ e }: { e: Ev }) {
  const r = e.p.rules, num = (k: string, l: string) => <label className="field"><span>{l}</span><input inputMode="numeric" value={r[k] ?? 0} onChange={x => e.setRules({ [k]: Number(x.target.value.replace(/\D/g, '')) || 0 })} /></label>, txt = (k: string, l: string, ph: string, max = 80) => <label className="field"><span>{l}</span><input value={r[k] ?? ''} maxLength={max} placeholder={ph} onChange={x => e.setRules({ [k]: x.target.value })} /></label>;
  return <div className="narrow">
    <label className="field big"><span>Name des Spieleabends</span><input autoFocus={!e.p.name} value={e.p.name} maxLength={60} placeholder="z. B. Silvester bei uns" onChange={x => e.setPack({ name: x.target.value })} /></label>
    <div className="field" role="radiogroup" aria-label="Ablauf"><span>Ablauf</span><div className="fmts">{FORMATS.map(f => <button key={f.id} type="button" role="radio" aria-checked={(r.format ?? 'fixed') === f.id} onClick={() => e.setRules({ format: f.id })}><Icon n={f.icon} /><b>{f.t}</b><small>{f.d}</small></button>)}</div></div>
    <Seg label="Wertung" v={r.teams ?? 0} set={teams => e.setRules({ teams })} o={[{ id: 0, t: 'Jeder für sich' }, { id: 2, t: '2 Teams' }, { id: 3, t: '3 Teams' }, { id: 4, t: '4 Teams' }]} />
    <Seg label="Zwischenstand zeigen" v={e.boards} set={b => e.setBoards(b)} o={[{ id: 'each', t: 'Nach jedem Spiel' }, { id: 'two', t: 'Nach jedem zweiten' }, { id: 'last', t: 'Nur vor dem Finale' }, ...(e.boards === 'own' ? [{ id: 'own' as const, t: 'Eigene Verteilung' }] : [])]} />
    <details className="more"><summary>Startpunkte und eigene Texte</summary><div className="two">{num('startCredit', 'Startpunkte je Spieler')}{num('estimateBonus', 'Setz auf mich: Bonus für den besten Tipp')}</div>
      <label className="field"><span>Notiz</span><input value={e.p.description} maxLength={300} onChange={x => e.setPack({ description: x.target.value })} /></label>
      <div className="two">{txt('tagline', 'Zeile unter dem Titel', 'z. B. Der große Jahresabschluss')}{txt('boardTitle', 'Name des Zwischenstands', 'Zwischenstand', 30)}{txt('winnerTitle', 'Titel des Siegers', 'JANIQUIZITION-Champion', 40)}{txt('winnerLine', 'Zeile unter dem Sieger', 'z. B. bringt das nächste Mal Pizza mit')}</div></details>
  </div>;
}

/* ---------------------------------------------------------------- 2 Spiele */
function Games({ e, say, onQuestions }: { e: Ev; say: ReturnType<typeof useToast>['show']; onQuestions: (cat: string) => void }) {
  const lib = useLib(), [open, setOpen] = useState<string | null>(null), [pick, setPick] = useState<null | 'game' | 'final' | 'old'>(null), [busy, setBusy] = useState(false), [fill, setF] = useState(() => getFill(e.p.id));
  const add = async (m: Mode, kind: 'round' | 'final' = 'round') => { if (busy) return; setBusy(true); setPick(null); const c = await e.add(m, kind); setBusy(false); if (!c) return say('Das Spiel ließ sich nicht hinzufügen.'); const n = e.free(m).length; say(`${gameLabel(m)} ist dabei${!fill ? ', noch ohne Fragen.' : n ? '. Fragen sind schon ausgewählt.' : '. Es gibt noch keine Fragen dafür.'}`, { label: fill ? 'Fragen ansehen' : 'Fragen hinzufügen', run: () => onQuestions(c) }); setTimeout(() => document.querySelector(`[data-cat="${c}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); };
  const taken = new Set(e.view.rounds.map(r => r.id)), old = lib.cats.filter(c => !taken.has(c.id) && !c.disabled && c.taskIds.length && (pick === 'final' ? c.kind === 'final' : c.kind !== 'final')), hasFinal = e.view.rounds.some(r => r.k === 'final');
  const oldList = <div className="picks">{old.map(c => <button key={c.id} onClick={() => { setPick(null); void e.add(c.mode ?? 'geo', pick === 'final' ? 'final' : 'round', c); }}><GameIcon mode={c.kind === 'final' && c.mode !== 'vote' ? 'final' : c.mode} /><span><b>{c.title}</b><small>{plural(c.taskIds.length, 'Frage', 'Fragen')}{c.usedInPacks.length ? `, aus „${c.usedInPacks[0].name}“` : ''}</small></span></button>)}</div>;
  return <div className="cols gcols">
    <section><h2>Ablauf</h2><Switch on={fill} set={on => { setF(on); setFill(e.p.id, on); }} t="Neue Spiele gleich mit Fragen füllen" s={fill ? undefined : 'Neue Spiele bleiben leer, du wählst die Fragen selbst.'} />
      {!e.view.rounds.length && <Empty title="Noch keine Spiele" text="Tippe auf ein Spiel, um es hinzuzufügen." />}
      <Sortable items={e.view.rounds} keyOf={r => r.id} label="Spiel" locked={r => r.k === 'final'} onMove={e.move} render={(r, handle, st) => { const isOpen = open === r.id, bz = r.cat?.buzzer, can = !!r.mode && BUZZER_MODES.includes(r.mode);
        return <div className="game" data-cat={r.id}><div className="gline">{handle}<span className="gno">{r.k === 'final' ? '' : st.index + 1}</span><GameIcon mode={r.k === 'final' && r.mode !== 'vote' ? 'final' : r.mode} />
          <button className="gmain" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}><b>{r.cat?.title ?? 'Fehlt'}</b><small>{r.k === 'final' ? 'Finale, ' : r.k === 'surprise' ? 'Überraschung, ' : ''}{r.qs.length ? `${plural(r.qs.length, 'Frage', 'Fragen')}, ${Math.round(roundSecs(r.qs, r.k === 'final') / 60)} min` : <em>noch keine Fragen</em>}{bz?.on ? ', mit Buzzer' : ''}</small></button>
          {can && <button className="btn plain bztog" aria-pressed={!!bz?.on} title="Wer es weiß, buzzert am Handy und antwortet laut. Du entscheidest." onClick={() => void e.change(r.id, { buzzer: { ...DEFAULT_BUZZER, ...bz, on: !bz?.on } }).then(c => { if (!bz?.on || isOpen) setOpen(c); })}><Icon n="bolt" />Buzzer {bz?.on ? 'an' : 'aus'}</button>}
          <button className="btn plain hide-s" onClick={() => onQuestions(r.id)}>Fragen</button>{r.k === 'final' ? <button className="iconbtn" title="Finale tauschen" aria-label="Finale tauschen" onClick={() => setPick('final')}><Icon n="wand" /></button> : <button className="iconbtn" title="Entfernen" aria-label={`${r.cat?.title ?? 'Spiel'} entfernen`} onClick={() => { const undo = e.remove(r.id); say(`${r.cat?.title ?? 'Spiel'} entfernt.`, { label: 'Rückgängig', run: undo }); }}><Icon n="trash" /></button>}</div>
          {isOpen && r.cat && <div className="gopt"><label className="field"><span>Name auf dem Fernseher</span><input defaultValue={r.cat.title} maxLength={40} onBlur={x => { const v = x.target.value.trim(); if (v && v !== r.cat!.title) void e.change(r.id, { title: v }).then(setOpen); }} /></label>
            {can && bz?.on && <><Seg label="Nach einer falschen Antwort" v={bz.wrong} set={wrong => void e.change(r.id, { buzzer: { ...bz, wrong } }).then(setOpen)} o={[{ id: 'open', t: 'Alle anderen dürfen wieder buzzern' }, { id: 'next', t: 'Der Nächste ist dran' }, { id: 'end', t: 'Auflösen' }]} /><Seg label="Falsche Antwort kostet" v={bz.minus} set={minus => void e.change(r.id, { buzzer: { ...bz, minus } }).then(setOpen)} o={[0, 50, 100].map(x => ({ id: x, t: x ? `${x} Punkte` : 'nichts' }))} /><Seg label="Zeit zum Antworten" v={bz.answerSeconds} set={answerSeconds => void e.change(r.id, { buzzer: { ...bz, answerSeconds } }).then(setOpen)} o={[5, 10, 15, 20].map(x => ({ id: x, t: `${x} s` }))} /></>}
            {r.k !== 'final' && <Switch on={r.k === 'surprise'} set={on => void e.surprise(r.id, on)} t="Als Überraschung ankündigen" />}</div>}</div>; }} />
      {!hasFinal && e.view.rounds.length > 0 && <button className="btn addfinal" onClick={() => setPick('final')}><Icon n="final" />Finale wählen</button>}
      <button className="btn only-m" onClick={() => setPick('game')}><Icon n="plus" />Spiel hinzufügen</button>
      <button className="link" onClick={() => setPick('old')}>Spielrunde aus einem anderen Abend übernehmen</button></section>
    <section className="hide-m"><h2>Spiel hinzufügen</h2><GameGrid modes={PLAN_MODES} count={m => e.free(m).length} onPick={m => void add(m)} /></section>
    {pick === 'game' && <GamePicker title="Spiel hinzufügen" modes={PLAN_MODES} count={m => e.free(m).length} onClose={() => setPick(null)} onPick={m => void add(m)} />}
    {pick === 'final' && <GamePicker title="Womit endet der Abend?" modes={['vote', ...PLAN_MODES.filter(m => m !== 'duel' && m !== 'impostor' && m !== 'panic')]} count={m => e.free(m).length} onClose={() => setPick(null)} onPick={m => void add(m, 'final')} before={old.length > 0 && <><h3>Fertige Finale</h3>{oldList}<h3>Oder ein neues Finale anlegen</h3></>} />}
    {pick === 'old' && <Dialog title="Spielrunde übernehmen" wide onClose={() => setPick(null)}>{old.length ? oldList : <Empty title="Keine weiteren Spielrunden vorhanden" />}</Dialog>}
  </div>;
}

/* ---------------------------------------------------------------- 3 Fragen */
function Questions({ e, cat, setCat, say, toGames }: { e: Ev; cat: string | null; setCat: (c: string) => void; say: ReturnType<typeof useToast>['show']; toGames: () => void }) {
  const lib = useLib(), rounds = e.view.rounds, idx = Math.max(0, rounds.findIndex(r => r.id === cat)), r = rounds[idx], { ask, node } = useConfirm();
  const [pick, setPick] = useState<null | { replace?: string }>(null), [edit, setEdit] = useState<EditTarget | null>(null), [test, setTest] = useState<number | null>(null), [mode, setMode] = useState(false), [bulk, setBulk] = useState(false);
  useEffect(() => { if (r && cat !== r.id) setCat(r.id); }, [r?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!r?.cat) return <Empty title="Noch keine Spiele" text="Die Fragen gehören immer zu einem Spiel."><button className="btn primary" onClick={toGames}>Spiele auswählen</button></Empty>;
  const lim = e.p.rules.tasksPerMode ?? 4, on = played(r.qs, lim, r.k === 'final'), mixed = r.k === 'final' && r.mode !== 'vote', fid = r.id;
  const set = (f: (ids: string[]) => string[]) => e.change(fid, f).then(setCat);
  const openQ = async (q: Q) => {
    const other = lib.packs.filter(p => p.id !== e.p.id && p.status !== 'archived' && p.show?.some(s => s.k !== 'board' && lib.catById.get(s.cat)?.taskIds.includes(q.id))); if (!other.length) return setEdit(targetOf(q));
    const a = await ask({ title: 'Wo soll die Änderung gelten?', text: <p>Diese Frage kommt auch in {other.map(p => `„${p.name}“`).join(', ')} vor.</p>, alt: 'Überall ändern', confirmLabel: 'Nur in diesem Abend' }); if (a === 'alt') return setEdit(targetOf(q)); if (a !== true) return;
    const d = await adm('POST', '/questions', { task: q.task, topic: q.topic }); if (!d.ok) return say(errText(d)); await lib.reload(); await set(ids => ids.map(i => (i === q.id ? d.data.id : i))); setEdit(targetOf(d.data));
  };
  const items: PreviewItem[] = r.qs.filter(q => !q.problems.length).map(q => ({ task: q.task, buzzer: r.cat!.buzzer, title: r.cat!.title }));
  return <div className="cols qcols">
    <nav className="glist" aria-label="Spiele">{rounds.map(x => <button key={x.id} aria-current={x.id === r.id ? 'true' : undefined} onClick={() => setCat(x.id)}><GameIcon mode={x.k === 'final' && x.mode !== 'vote' ? 'final' : x.mode} size={34} /><span>{x.cat?.title ?? 'Fehlt'}</span><small className={x.qs.length && x.qs.every(q => !q.problems.length) ? '' : 'bad'}>{x.qs.length}</small></button>)}</nav>
    <section><div className="shead"><h2>{r.cat.title}</h2><button className="btn plain" disabled={!items.length} onClick={() => setTest(0)}><Icon n="play" />Testen</button>{r.qs.length > 0 && <button className="btn plain" onClick={() => { const before = r.qs.map(x => x.id); void set(() => []); say(`${plural(before.length, 'Frage', 'Fragen')} aus dem Spiel genommen. In der Bibliothek bleiben sie erhalten.`, { label: 'Rückgängig', run: () => void set(() => before) }); }}>Alle entfernen</button>}<button className="btn" onClick={() => setPick({})}>Fragen auswählen</button>{!mixed && r.mode && BULK[r.mode] && <button className="btn" onClick={() => setBulk(true)}>Mehrere Fragen einfügen</button>}<button className="btn primary" onClick={() => (mixed || !r.mode ? setMode(true) : setEdit({ mode: r.mode }))}>Neue Frage</button></div>
      {r.k !== 'final' && r.qs.filter(q => !q.task.practice).length > lim && <div className="note"><span>Gespielt werden die ersten {lim} Fragen, der Rest ist Reserve.</span><button className="btn" onClick={() => e.setRules({ tasksPerMode: 12 })}>In allen Spielen alle Fragen spielen</button></div>}
      {!r.qs.length && <Empty title="Noch keine Fragen" text="Wähle vorhandene Fragen aus oder schreib eine neue." />}
      <Sortable items={r.qs} keyOf={q => q.id} label="Frage" onMove={(f, t) => void set(ids => { const a = ids.slice(), [m] = a.splice(f, 1); a.splice(t, 0, m); return a; })} render={(q, h, st) => <div className={`qrow ${on.has(q.id) ? '' : 'spare'}`}>{h}<span className="gno">{st.index + 1}</span>
        <button className="gmain" onClick={() => void openQ(q)}><b>{textOf(q.task) || 'Ohne Text'}</b><small>{q.problems.length || q.archived ? <em>{q.archived ? 'Archiviert' : 'Unvollständig'}: {q.archived ? 'tausche die Frage aus' : q.problems[0]}</em> : <>{q.task.practice ? 'Probe ohne Punkte. ' : !on.has(q.id) ? 'Reserve. ' : ''}{mixed ? gameLabel(q.mode) + ': ' : ''}{answerOf(q.task)}</>}</small></button>
        <RowMenu><button onClick={() => void openQ(q)}>Bearbeiten</button><button disabled={!!q.problems.length} onClick={() => setTest(items.findIndex(i => i.task === q.task))}>Testen</button><button onClick={() => setPick({ replace: q.id })}>Austauschen</button><button onClick={async () => { const d = await adm('POST', '/questions', { task: q.task, topic: q.topic }); if (!d.ok) return say(errText(d)); await lib.reload(); await set(ids => ids.flatMap(i => (i === q.id ? [i, d.data.id] : [i]))); setEdit(targetOf(d.data)); }}>Duplizieren</button></RowMenu>
        <button className="iconbtn" title="Aus dem Spiel nehmen" aria-label={`Frage ${st.index + 1} aus dem Spiel nehmen`} onClick={() => { const before = r.qs.map(x => x.id); void set(ids => ids.filter(i => i !== q.id)); say('Aus dem Spiel genommen. In der Bibliothek bleibt die Frage erhalten.', { label: 'Rückgängig', run: () => void set(() => before) }); }}><Icon n="x" /></button></div>} /></section>
    {pick && <QuestionPicker mode={mixed ? null : r.mode} exclude={rounds.flatMap(x => x.qs)} single={!!pick.replace} onClose={() => setPick(null)} onPick={ids => { const rep = pick.replace; setPick(null); void set(cur => (rep ? cur.map(i => (i === rep ? ids[0] : i)) : [...cur, ...ids])); }} onNew={() => { setPick(null); if (r.mode && !mixed) setEdit({ mode: r.mode }); else setMode(true); }} />}
    {mode && <GamePicker title="Für welches Spiel ist die Frage?" onClose={() => setMode(false)} onPick={m => { setMode(false); setEdit({ mode: m }); }} />}
    {bulk && r.mode && <BulkImport mode={r.mode} count={r.qs.length} buzzer={r.cat.buzzer} onClose={() => setBulk(false)} onDone={async (ids, msg) => { await lib.reload(); if (ids.length) await set(cur => [...cur, ...ids]); say(msg); }} />}
    {edit && <QuestionEditor target={edit} where={`„${e.p.name}“`} queue={edit.id ? r.qs : undefined} onClose={() => setEdit(null)} onSaved={async (q, fresh) => { await lib.reload(); if (fresh) await set(ids => [...ids, q.id]); }} />}
    {test !== null && <Preview items={items} start={Math.max(0, test)} onClose={() => setTest(null)} />}{node}
  </div>;
}

/** Fragen aus der Bibliothek wählen; was inhaltlich schon im Abend steckt, wird gar nicht erst angeboten. */
export function QuestionPicker({ mode, exclude, single, onPick, onClose, onNew }: { mode: Mode | null; exclude: Q[]; single: boolean; onPick: (ids: string[]) => void; onClose: () => void; onNew: () => void }) {
  const lib = useLib(), [q, setQ] = useState(''), [topic, setTopic] = useState(''), [sel, setSel] = useState<string[]>([]), [max, setMax] = useState(60), [src, setSrc] = useState<Source>(''), [order, setOrder] = useState<Order>('');
  const pool = useMemo(() => { const sig = new Set(exclude.map(x => signature(x.task))); return lib.qs.filter(x => !x.archived && !x.problems.length && x.mode !== 'codebreak' && (!mode || x.mode === mode) && !exclude.some(y => y.id === x.id) && !sig.has(signature(x.task))).sort((a, b) => a.usedIn.length - b.usedIn.length); }, [lib.qs, mode, exclude]);
  const topics = [...new Set(pool.map(x => x.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), n = q.toLowerCase(), list = pool.filter(bySource(src)).filter(x => (!topic || x.topic === topic) && (!n || `${textOf(x.task)} ${answerOf(x.task)} ${x.task.prompt} ${x.topic}`.toLowerCase().includes(n))); if (order) list.sort((a, b) => b.created - a.created);
  const click = (id: string) => (single ? onPick([id]) : setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id])));
  return <Dialog title={single ? 'Frage austauschen' : 'Fragen auswählen'} wide onClose={onClose} actions={<><button className="btn plain grow-l" onClick={onNew}><Icon n="plus" />Neue Frage schreiben</button>{!single && <button className="btn primary" disabled={!sel.length} onClick={() => onPick(sel)}>{sel.length ? `${plural(sel.length, 'Frage', 'Fragen')} hinzufügen` : 'Hinzufügen'}</button>}</>}>
    <div className="filters"><SearchBox value={q} onChange={setQ} placeholder="Frage oder Antwort suchen" />{topics.length > 1 && <select aria-label="Thema" value={topic} onChange={x => setTopic(x.target.value)}><option value="">Alle Themen</option>{topics.map(t => <option key={t}>{t}</option>)}</select>}<SourceFilter src={src} setSrc={setSrc} order={order} setOrder={setOrder} /></div>
    <div className="picks">{list.slice(0, max).map(x => <button key={x.id} aria-pressed={single ? undefined : sel.includes(x.id)} onClick={() => click(x.id)}><span className="tick">{sel.includes(x.id) && <Icon n="check" />}</span><span><b>{textOf(x.task)}</b><small>{[mode ? '' : gameLabel(x.mode), answerOf(x.task)].filter(Boolean).join(': ')}</small></span><em>{x.usedIn.length ? `schon in ${plural(x.usedIn.length, 'Runde', 'Runden')}` : 'unbenutzt'}</em></button>)}</div>
    {!list.length && <Empty title={pool.length ? 'Nichts gefunden' : 'Keine weiteren Fragen vorhanden'} text={pool.length ? 'Versuch es mit einem anderen Wort oder Thema.' : 'Alle Fragen für dieses Spiel sind schon dabei.'} />}{list.length > max && <button className="btn" onClick={() => setMax(max + 60)}>Mehr anzeigen</button>}
  </Dialog>;
}

/* ---------------------------------------------------------------- 4 Übersicht */
function Overview({ e, go, say }: { e: Ev; go: (step: number, cat?: string) => void; say: (t: string) => void }) {
  const [vers, setVers] = useState<any[] | null>(null), [test, setTest] = useState(false), { ask, node } = useConfirm();
  useEffect(() => { if (e.status === 'saved') void e.peek(); }, [e.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const load = () => adm('GET', `/packs/${e.p.id}/versions`).then(r => r.ok && setVers(r.data)), r = e.p.rules, items: PreviewItem[] = e.view.rounds.flatMap(x => x.qs.filter(q => !q.problems.length).map(q => ({ task: q.task, buzzer: x.cat?.buzzer, title: x.cat?.title })));
  const extra = e.problems.length ? [] : e.serverErrs;
  return <div className="narrow">
    {e.problems.length > 0 || extra.length > 0 ? <div className="todo" role="status"><b>Das fehlt noch</b><ul>{e.problems.map((x, i) => <li key={i}>{x.t} <button className="link" onClick={() => go(x.step, x.cat)}>Beheben</button></li>)}{extra.map(x => <li key={x}>{x}</li>)}</ul></div>
      : <p className="readyline"><Icon n="check" />Alles bereit. {plural(e.view.questions, 'Frage', 'Fragen')} in {plural(e.view.rounds.length, 'Spiel', 'Spielen')}, etwa {e.view.minutes} Minuten.</p>}
    <p className="mut">{FORMATS.find(f => f.id === (r.format ?? 'fixed'))!.t}, {r.teams ? `${r.teams} Teams` : 'jeder für sich'}. <button className="link" onClick={() => go(0)}>Ändern</button></p>
    <ol className="run">{e.view.rounds.map((x, i) => { const on = played(x.qs, r.tasksPerMode ?? 4, x.k === 'final'), next = e.p.show?.[x.i + 1]; return <li key={x.id}><button onClick={() => go(2, x.id)}><span className="gno">{x.k === 'final' ? '' : i + 1}</span><GameIcon mode={x.k === 'final' && x.mode !== 'vote' ? 'final' : x.mode} /><span><b>{x.cat?.title}</b><small>{x.k === 'final' ? 'Finale, ' : ''}{plural(on.size, 'Frage', 'Fragen')}{x.cat?.buzzer?.on ? ', mit Buzzer' : ''}</small></span><small>{Math.round(roundSecs(x.qs.filter(q => on.has(q.id)), x.k === 'final') / 60)} min</small></button>{(next?.k === 'board' || (r.boardEveryRound && x.k !== 'final')) && <span className="brd">{r.boardTitle || 'Zwischenstand'}</span>}</li>; })}</ol>
    <button className="btn" disabled={!items.length} onClick={() => setTest(true)}><Icon n="play" />Alle Fragen durchklicken</button>
    <details className="more" onToggle={x => { if (x.currentTarget.open) void load(); }}><summary>Frühere Fassungen</summary><p className="mut">Änderungen gelten automatisch für neue Räume. Laufende Shows behalten ihren Stand.</p>{vers?.map(v => <div className="ver" key={v.ref}><span>Fassung {v.version} vom {fmtDate(v.created)}, {plural(v.questions, 'Frage', 'Fragen')}</span>{v.current ? <small>aktuell</small> : <button className="link" onClick={async () => { if (!(await ask({ title: `Fassung ${v.version} verwenden?`, text: <p>Neue Räume spielen dann diese Fassung, bis du den Abend wieder änderst.</p>, confirmLabel: 'Verwenden' }))) return; const x = await adm('POST', `/packs/${e.p.id}/rollback`, { version: v.version }); if (x.ok) { say(`Fassung ${v.version} wird jetzt gespielt.`); await e.takeTheirs(); void load(); } else say(errText(x)); }}>Verwenden</button>}</div>)}</details>
    {test && <Preview items={items} onClose={() => setTest(false)} />}{node}
  </div>;
}
