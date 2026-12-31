// Fragenbibliothek: suchen, filtern, schreiben, testen.
import { useMemo, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { answerOf, textOf, useLib, type Q } from './lib';
import { GAME_LIST, GamePicker, QuestionEditor, targetOf, type EditTarget } from './QuestionEditor';
import { Preview } from './Preview';
import { Badge, Empty, GameIcon, gameLabel, PageHead, plural, RowMenu, SearchBox, Toast, useConfirm, useToast } from './ui';

export function Library() {
  const lib = useLib(), [q, setQ] = useState(''), [mode, setMode] = useState(''), [topic, setTopic] = useState(''), [show, setShow] = useState('all'), [max, setMax] = useState(50), [pick, setPick] = useState(false), [edit, setEdit] = useState<EditTarget | null>(null), [test, setTest] = useState<Q | null>(null), t = useToast(), { ask, node } = useConfirm();
  const list = useMemo(() => { const n = q.toLowerCase(); return lib.qs.filter(x => x.archived === (show === 'arch') && (!mode || x.mode === mode) && (!topic || x.topic === topic) && (show === 'free' ? !x.usedIn.length : show === 'todo' ? x.problems.length > 0 : true) && (!n || `${textOf(x.task)} ${x.task.prompt} ${answerOf(x.task)} ${x.topic}`.toLowerCase().includes(n))); }, [lib.qs, q, mode, topic, show]);
  const run = async (r: Promise<any>, ok: string, undo?: () => void) => { const x = await r; await lib.reload(); t.show(x.ok ? ok : errText(x), x.ok && undo ? { label: 'Rückgängig', run: undo } : undefined); return x; };
  const arch = async (id: string, on: boolean, quiet = false): Promise<void> => { await run(adm('PUT', '/questions/' + id, { archived: on }), on ? 'Im Archiv.' : 'Wieder in der Bibliothek.', quiet ? undefined : () => void arch(id, !on, true)); };
  const neu = () => (mode ? setEdit({ mode: mode as Mode }) : setPick(true)), filtered = !!(q || mode || topic || show !== 'all');
  return <div className="page"><div className="pbody"><PageHead title="Fragenbibliothek"><button className="btn primary" onClick={neu}><Icon n="plus" />Neue Frage{mode ? ` für ${gameLabel(mode)}` : ''}</button></PageHead>
    <div className="filters"><SearchBox value={q} onChange={setQ} placeholder="Frage oder Antwort suchen" /><select aria-label="Spiel" value={mode} onChange={e => setMode(e.target.value)}><option value="">Alle Spiele</option>{GAME_LIST.map(m => <option key={m} value={m}>{gameLabel(m)}</option>)}</select><select aria-label="Thema" value={topic} onChange={e => setTopic(e.target.value)}><option value="">Alle Themen</option>{lib.topics.map(x => <option key={x}>{x}</option>)}</select><select aria-label="Anzeige" value={show} onChange={e => setShow(e.target.value)}><option value="all">Alle aktiven</option><option value="free">Noch nirgends verwendet</option><option value="todo">Unvollständige</option><option value="arch">Archiv</option></select></div>
    <p className="mut count">{plural(list.length, 'Frage', 'Fragen')}{filtered && <button className="link" onClick={() => { setQ(''); setMode(''); setTopic(''); setShow('all'); }}>Filter zurücksetzen</button>}</p>
    <div className="rows">{list.slice(0, max).map(x => <div className="qrow" key={x.id}><GameIcon mode={x.mode} size={38} /><button className="gmain" onClick={() => setEdit(targetOf(x))}><b>{textOf(x.task) || 'Ohne Text'}</b><small>{answerOf(x.task) || gameLabel(x.mode)}</small></button>{x.problems.length > 0 && <Badge kind="warn" title={x.problems.join('\n')}>unvollständig</Badge>}<small className="top hide-s">{x.topic}</small><button className="btn plain hide-s" disabled={!!x.problems.length || x.mode === 'codebreak'} onClick={() => setTest(x)}>Testen</button>
      <RowMenu><button onClick={() => setEdit(targetOf(x))}>Bearbeiten</button><button disabled={!!x.problems.length} onClick={() => setTest(x)}>Testen</button><button onClick={async () => { const d = await adm('POST', '/questions', { task: x.task, topic: x.topic }); await lib.reload(); if (d.ok) setEdit(targetOf(d.data)); else t.show(errText(d)); }}>Duplizieren</button><button onClick={() => void arch(x.id, !x.archived)}>{x.archived ? 'Zurückholen' : 'Ins Archiv'}</button>
        {!x.usedIn.length && <button className="danger" onClick={async () => { if (await ask({ title: 'Frage endgültig löschen?', text: <p>„{textOf(x.task)}“ lässt sich danach nicht wiederherstellen.</p>, confirmLabel: 'Löschen', danger: true })) void run(adm('DELETE', '/questions/' + x.id), 'Gelöscht.'); }}>Löschen</button>}</RowMenu></div>)}</div>
    {lib.ready && !list.length && <Empty title="Keine Fragen gefunden" text={filtered ? 'Versuch es mit weniger Filtern.' : 'Schreib die erste Frage.'} />}{list.length > max && <button className="btn" onClick={() => setMax(max + 50)}>Mehr anzeigen</button>}
    {pick && <GamePicker title="Für welches Spiel ist die Frage?" onClose={() => setPick(false)} onPick={m => { setPick(false); setEdit({ mode: m }); }} />}
    {edit && <QuestionEditor target={edit} queue={edit.id ? list : undefined} onClose={() => setEdit(null)} onSaved={async () => { await lib.reload(); t.show('Frage gespeichert.'); }} />}{test && <Preview items={[{ task: test.task }]} onClose={() => setTest(null)} />}{node}<Toast msg={t.msg} close={t.close} />
  </div></div>;
}
