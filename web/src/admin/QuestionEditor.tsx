// Frage schreiben: links die wenigen nötigen Felder, rechts läuft die echte Vorschau mit, unten bleibt die Fußleiste immer erreichbar.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { normalizeTask, validateTask } from '../../../shared/validate';
import { GAMES } from '../../../shared/games';
import { META } from '../tv/meta';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { MoreForm, newTask, TaskForm } from './forms';
import { LivePreview, Preview } from './Preview';
import { SceneBuilder } from './SceneBuilder';
import { useLib, type Q } from './lib';
import { Dialog, GameIcon, gameLabel, guard, plural, useConfirm } from './ui';

export const GAME_LIST = GAMES.filter(g => g.mode !== 'final-lock').map(g => g.mode as Mode);
/** Spiel wählen – große Kacheln mit Name und einem Satz. */
export function GamePicker({ title, onPick, onClose, count, on, modes = GAME_LIST, before }: { on?: (m: Mode) => number; before?: React.ReactNode; title: string; onPick: (m: Mode) => void; onClose: () => void; count?: (m: Mode) => number; modes?: Mode[] }) {
  return <Dialog title={title} wide onClose={onClose}>{before}<GameGrid modes={modes} onPick={onPick} count={count} on={on} /></Dialog>;
}
export function GameGrid({ modes = GAME_LIST, onPick, count, on, compact }: { modes?: Mode[]; onPick: (m: Mode) => void; count?: (m: Mode) => number; /** wie oft das Spiel schon dabei ist */ on?: (m: Mode) => number; compact?: boolean }) {
  return <div className={`games ${compact ? 'compact' : ''}`}>{modes.map(m => { const n = on?.(m) ?? 0; return <button key={m} type="button" className={n ? 'has' : ''} title={compact ? META[m].tell : undefined} onClick={() => onPick(m)}><GameIcon mode={m} size={compact ? 38 : 44} /><span><b>{gameLabel(m)}</b>{!compact && <small>{META[m].tell}</small>}{count && <em>{plural(count(m), 'freie Frage', 'freie Fragen')}</em>}</span>{n > 0 && <i className="dabei"><Icon n="check" />{n > 1 ? `${n}×` : 'dabei'}</i>}</button>; })}</div>;
}

export interface EditTarget { id?: string; mode?: Mode; task?: any; topic?: string; updated?: number }
export const targetOf = (q: Q): EditTarget => ({ id: q.id, task: q.task, topic: q.topic, updated: q.updated });
const strip = (t: any) => JSON.stringify(t);

/**
 * where = Hinweis, wohin die Frage kommt. queue = Fragen, die „Speichern und nächste“ der Reihe nach öffnet; ohne queue beginnt eine neue leere Frage desselben Spiels.
 */
export function QuestionEditor({ target, where, queue, onClose, onSaved }: { target: EditTarget; where?: string; queue?: Q[]; onClose: () => void; onSaved: (q: Q, isNew: boolean) => void | Promise<void> }) {
  const [cur, setCur] = useState(target);
  return <EditorForm key={(cur.id ?? 'neu') + (cur as any).n} target={cur} where={where} queue={queue} onClose={onClose} onSaved={onSaved} open={t => setCur({ ...t, n: Math.random() } as any)} />;
}
function EditorForm({ target, where, queue, onClose, onSaved, open }: { target: EditTarget; where?: string; queue?: Q[]; onClose: () => void; onSaved: (q: Q, isNew: boolean) => void | Promise<void>; open: (t: EditTarget) => void }) {
  const lib = useLib(), first = useRef(target.task ?? newTask(target.mode ?? 'geo')), [task, setTask] = useState<any>(first.current), [topic, setTopic] = useState(target.topic ?? ''), m = task.mode as Mode;
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [test, setTest] = useState(false), [scene, setScene] = useState(false), [scenes, setScenes] = useState(lib.scenes), { ask, node } = useConfirm(), body = useRef<HTMLDivElement>(null);
  const set = (p: any) => { setMsg(''); setTask((t: any) => ({ ...t, ...p })); };
  const problems = useMemo(() => validateTask(normalizeTask(task), id => scenes.some(s => s.id === id)), [task, scenes]);
  const dirty = strip(task) !== strip(first.current) || topic !== (target.topic ?? ''), key = 'adm.q.' + (target.id ?? 'neu-' + m);
  const [draft, setDraft] = useState<any>(() => { try { const d = JSON.parse(localStorage.getItem(key) ?? 'null'); return d && strip(d.task) !== strip(first.current) ? d : null; } catch { return null; } });
  const forget = () => { try { localStorage.removeItem(key); } catch { /* */ } };
  useEffect(() => { if (!dirty) return; const h = setTimeout(() => { try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), task, topic })); } catch { /* Bild zu groß für den Zwischenspeicher */ } }, 400); return () => clearTimeout(h); }, [task, topic, dirty, key]);
  useEffect(() => { const was = guard.dirty; const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener('beforeunload', h); guard.dirty = was || dirty; return () => { window.removeEventListener('beforeunload', h); guard.dirty = was; }; }, [dirty]);
  const live = lib.packs.filter(p => p.status !== 'archived'), uses = target.id ? live.filter(p => p.show?.some(s => s.k !== 'board' && lib.catById.get(s.cat)?.taskIds.includes(target.id!))) : [];

  const save = async (then: 'close' | 'next' | 'copy') => {
    if (busy) return; setBusy(true); setMsg(''); const fresh = !target.id || then === 'copy';
    const r = fresh ? await adm('POST', '/questions', { task, topic }) : await adm('PUT', `/questions/${target.id}?sync=1`, { task, topic, ifUpdated: target.updated });
    if (!r.ok) { setBusy(false); return setMsg(errText(r)); } forget(); first.current = task; await onSaved(r.data, fresh); setBusy(false);
    if (then === 'copy') return open(targetOf(r.data)); if (then === 'close') return onClose();
    const i = queue?.findIndex(q => q.id === target.id) ?? -1, n = i >= 0 ? queue![i + 1] : undefined; if (n) open(targetOf(n)); else if (target.id) onClose(); else open({ mode: m, topic });
  };
  const close = async () => { if (!dirty) return onClose(); const c = await ask({ title: 'Änderungen speichern?', text: <p>Du hast an dieser Frage etwas geändert.</p>, alt: 'Verwerfen', confirmLabel: 'Speichern' }); if (c === true) void save('close'); else if (c === 'alt') { forget(); onClose(); } };
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save('close'); } else if (e.key === 'Escape' && !document.querySelector('.modalbox')) void close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  const next = queue && target.id ? queue.findIndex(q => q.id === target.id) < queue.length - 1 : !target.id;

  if (m === 'codebreak') return <Dialog title="Codebreak" onClose={onClose}><p>Dieses Spiel gibt es nicht mehr. Die Frage bleibt gespeichert, lässt sich aber nicht mehr bearbeiten.</p><p className="mut">{task.prompt}</p></Dialog>;
  return <div className="full qed" role="dialog" aria-label={target.id ? 'Frage bearbeiten' : 'Neue Frage'}>
    <header className="fhead"><GameIcon mode={m} size={44} /><div><h1>{target.id ? 'Frage bearbeiten' : 'Neue Frage'}</h1><p>{gameLabel(m)}{where ? ` für ${where}` : ''}</p></div><button className="iconbtn" aria-label="Schließen" onClick={close}><Icon n="x" /></button></header>
    <div className="qbody" ref={body}><div className="qform">
      {draft && !dirty && <div className="note"><span>Es gibt nicht gespeicherte Eingaben vom {new Date(draft.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}.</span><button className="btn" onClick={() => { setTask(draft.task); setTopic(draft.topic ?? ''); setDraft(null); }}>Wiederherstellen</button><button className="btn plain" onClick={() => { forget(); setDraft(null); }}>Verwerfen</button></div>}
      {uses.length > 1 && <p className="note">Diese Frage kommt in {uses.map(p => `„${p.name}“`).join(', ')} vor. Änderungen gelten überall.</p>}
      <TaskForm task={task} set={set} scenes={scenes} onNewScene={() => setScene(true)} onErr={setMsg} />
      <label className="field"><span>Thema</span><input list="topics" value={topic} maxLength={60} placeholder="z. B. Film" onChange={e => setTopic(e.target.value)} /><small>Zum Wiederfinden und für den Schnellstart.</small><datalist id="topics">{lib.topics.map(t => <option key={t} value={t} />)}</datalist></label>
      <details className="more"><summary>Zeit, Punkte und Spielweise</summary><MoreForm task={task} set={set} /></details>
    </div><LivePreview task={task} problems={problems} /></div>
    <footer className="ffoot">{msg ? <span className="bad grow" role="alert">{msg}</span> : <span className="grow">{problems.length ? `Noch ${plural(problems.length, 'Angabe', 'Angaben')} nötig` : dirty ? '' : target.id ? 'Gespeichert' : ''}</span>}
      <button className="btn plain only-s" disabled={problems.length > 0} onClick={() => setTest(true)}>Testen</button>
      {target.id && <button className="btn plain" disabled={busy} onClick={() => save('copy')}>{dirty ? 'Als Kopie speichern' : 'Duplizieren'}</button>}
      {next && <button className="btn" disabled={busy} onClick={() => save('next')}>Speichern und nächste</button>}<button className="btn primary" disabled={busy} onClick={() => save('close')}>Speichern</button></footer>
    {test && <Preview items={[{ task }]} onClose={() => setTest(false)} />}
    {scene && <SceneBuilder onClose={() => setScene(false)} onSaved={s => { setScenes(l => [...l, s]); set({ scene: s.id }); setScene(false); }} />}{node}
  </div>;
}
