// „Mehrere Fragen einfügen“: extern vorbereitete Fragen als JSON prüfen, ansehen und nach Bestätigung übernehmen.
// Es werden immer neue Fragen angelegt. Bestehende werden nie verändert.
import { useMemo, useState } from 'react';
import type { BuzzerOpts, Mode } from '../../../shared/types';
import { signature } from '../../../shared/plan';
import { normalizeTask, validateTask } from '../../../shared/validate';
import { adm, errText } from './api';
import { newTask } from './forms';
import { answerOf, textOf, useLib, type Cat } from './lib';
import { Preview } from './Preview';
import { Dialog, gameLabel, plural } from './ui';

/** So viele Fragen fasst eine Spielrunde. */
const MAX = 12;
interface Format { example: any; must: string[]; rules: string[] }
export const BULK: Partial<Record<Mode, Format>> = {
  link: { must: ['answer', 'clues'], example: { topic: 'Film', answer: 'Titanic', accept: ['Die Titanic'], clues: ['Eine Tür sorgt bis heute für Streit.', 'Die Kapelle spielte bis zum Schluss.', 'Leonardo DiCaprio gewann seine Fahrkarte beim Pokern.', 'Das Schiff galt als unsinkbar und traf einen Eisberg.'], explain: 'Die Titanic sank im April 1912 auf ihrer ersten Fahrt.' },
    rules: ['„clues“ enthält genau vier Hinweise, vom schwersten zum leichtesten.', 'Kein Hinweis nennt die Lösung.', '„accept“ enthält weitere richtige Schreibweisen.'] },
  corridor: { must: ['prompt', 'answer', 'unit'], example: { topic: 'Geografie', prompt: 'Wie hoch ist die Zugspitze?', answer: 2962, unit: 'Meter', explain: 'Die Zugspitze ist der höchste Berg Deutschlands.' },
    rules: ['„answer“ ist eine Zahl ohne Anführungszeichen und ohne Tausenderpunkt. Kommazahlen mit Punkt: 3.5', '„unit“ ist Pflicht, zum Beispiel Meter, Jahre oder Personen.'] },
  twist: { must: ['twisted', 'answer'], example: { topic: 'Film', prompt: 'Welcher Filmtitel steckt dahinter?', twisted: 'Langsam & Gelassen', answer: 'Fast & Furious', accept: ['The Fast and the Furious'], explain: 'Der erste Teil kam 2001 ins Kino.' },
    rules: ['„twisted“ ist der ins Gegenteil verdrehte Titel, „answer“ das Original.', '„accept“ enthält weitere richtige Schreibweisen.'] },
  unique: { must: ['prompt', 'valid'], example: { topic: 'Geografie', prompt: 'Nenne ein Nachbarland von Deutschland.', closed: true, valid: [{ name: 'Dänemark', variants: [] }, { name: 'Polen', variants: [] }, { name: 'Tschechien', variants: ['Tschechische Republik'] }, { name: 'Österreich', variants: [] }, { name: 'Schweiz', variants: ['Die Schweiz'] }, { name: 'Frankreich', variants: [] }, { name: 'Luxemburg', variants: [] }, { name: 'Belgien', variants: [] }, { name: 'Niederlande', variants: ['Holland', 'Die Niederlande'] }], explain: 'Deutschland hat neun Nachbarländer.' },
    rules: ['„valid“ enthält mindestens drei und höchstens 60 gültige Antworten.', '„closed“: true nur, wenn die Liste vollständig ist. Dann zählt alles andere als falsch. Bei false entscheidest du über unbekannte Antworten.'] },
  bluff: { must: ['prompt', 'answer'], example: { topic: 'Tiere', prompt: 'Welche Form hat der Kot von Wombats?', answer: 'Würfel', accept: ['würfelförmig'], explain: 'Wombats setzen würfelförmigen Kot ab, der nicht wegrollt.' },
    rules: ['„answer“ ist kurz (höchstens 60 Zeichen), überraschend und wahr.', 'Zur Frage müssen sich glaubwürdige falsche Antworten erfinden lassen.'] },
  vote: { must: ['prompt'], example: { topic: 'Freunde', prompt: 'Wer von uns würde am ehesten seinen eigenen Geburtstag vergessen?' },
    rules: ['Jede Frage lässt sich mit dem Namen einer Person aus der Runde beantworten.', 'Es gibt keine richtige Lösung. Es zählt, wen die meisten wählen.'] },
};
const template = (m: Mode) => { const f = BULK[m]!; return `Erstelle 10 Fragen für das Spiel „${gameLabel(m)}“ auf Deutsch.\nAntworte nur mit gültigem JSON: einer Liste, in der jede Frage genau so aufgebaut ist wie im Beispiel.\n\nRegeln:\n${[...f.rules, '„topic“ ist das Thema in einem Wort.', ...(f.example.explain ? ['„explain“ ist ein kurzer Satz zur Auflösung.', 'Alle Fakten müssen stimmen.'] : [])].map(r => '- ' + r).join('\n')}\n\nBeispiel:\n${JSON.stringify([f.example], null, 2)}`; };

interface Row { task: any; topic: string; errs: string[]; dup: string }
/** Liest Listen, einzelne Objekte, {"fragen":[…]} und Antworten mit Text oder ``` drumherum. */
function parse(text: string): { list: any[]; err: string } {
  const t = text.trim(); if (!t) return { list: [], err: '' };
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t)?.[1], a = t.search(/[[{]/), b = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}')); let first = '';
  for (const s of [t, fence, a >= 0 && b > a ? t.slice(a, b + 1) : '']) {
    if (!s) continue;
    try { const j = JSON.parse(s.trim()), l = Array.isArray(j) ? j : j && typeof j === 'object' ? [j.fragen, j.questions, j.items].find(Array.isArray) ?? [j] : null; if (l) return { list: l, err: '' }; } catch (e: any) { first = where(s.trim(), e); }
  }
  return { list: [], err: first || 'Hier steht kein JSON. Kopiere die komplette Antwort von der ersten eckigen Klammer bis zur letzten.' };
}
function where(s: string, e: any) { const p = /position (\d+)/.exec(String(e?.message))?.[1]; const at = p ? ` Der Fehler liegt in Zeile ${s.slice(0, +p).split('\n').length}, bei „${s.slice(Math.max(0, +p - 20), +p + 20).replace(/\s+/g, ' ')}“.` : ''; return `Das JSON ist nicht vollständig oder enthält einen Schreibfehler.${at} Häufig fehlt ein Komma oder eine Klammer.`; }
const NAMES: Record<string, string> = { answer: 'Lösung', clues: 'Hinweise', prompt: 'Frage', unit: 'Einheit', twisted: 'verdrehter Text', valid: 'gültige Antworten' };
/** Texte, die beim Speichern gekürzt würden, lieber melden als still abschneiden. */
function cut(raw: any, t: any): string[] { return ['prompt', 'answer', 'unit', 'twisted', 'explain'].filter(k => typeof raw[k] === 'string' && typeof t[k] === 'string' && raw[k].trim().length > t[k].length).map(k => `„${k}“ ist zu lang (höchstens ${t[k].length} Zeichen)`); }
function read(mode: Mode, raw: any, have: Map<string, string>, seen: Set<string>): Row {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { task: newTask(mode), topic: '', errs: ['Das ist keine Frage im erwarteten Aufbau'], dup: '' };
  const r = { ...(raw.task && typeof raw.task === 'object' ? { topic: raw.topic, ...raw.task } : raw) }, errs: string[] = [];
  if (r.mode && r.mode !== mode) errs.push(`Gehört zu einem anderen Spiel („${gameLabel(r.mode) || r.mode}“)`);
  const f = BULK[mode]!; for (const k of f.must) if (r[k] === undefined || r[k] === null || r[k] === '') errs.push(`„${k}“ fehlt (${NAMES[k]})`);
  if (mode === 'corridor' && r.answer !== undefined && typeof r.answer !== 'number') errs.push('„answer“ muss eine reine Zahl sein, ohne Anführungszeichen und Tausenderpunkt');
  if (mode === 'link' && Array.isArray(r.clues) && r.clues.length !== 4) errs.push(`Es sind ${r.clues.length} statt vier Hinweise`);
  if (mode === 'unique' && Array.isArray(r.valid)) { r.valid = r.valid.map((v: any) => (typeof v === 'string' ? { name: v, variants: [] } : v)); if (r.valid.length > 60) errs.push('Mehr als 60 gültige Antworten'); }
  if (typeof r.accept === 'string') r.accept = [r.accept];
  const task: any = normalizeTask({ ...newTask(mode), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== '')), mode }); errs.push(...cut(r, task));
  if (mode === 'link' && Array.isArray(r.clues) && r.clues.some((c: any, i: number) => typeof c === 'string' && i < 4 && c.trim().length > 220)) errs.push('Ein Hinweis ist länger als 220 Zeichen');
  if (!errs.length) errs.push(...validateTask(task));
  const sig = errs.length ? '' : signature(task), dup = !sig ? '' : have.has(sig) ? `Gibt es schon in der Bibliothek: „${have.get(sig)}“` : seen.has(sig) ? 'Kommt in dieser Liste doppelt vor' : ''; if (sig) seen.add(sig);
  return { task, topic: typeof r.topic === 'string' ? r.topic.trim().slice(0, 80) : '', errs, dup };
}

export function BulkImport({ mode, count, buzzer, onClose, onDone }: { mode: Mode; count: number; buzzer?: Cat['buzzer']; onClose: () => void; onDone: (ids: string[], msg: string) => void | Promise<void> }) {
  const lib = useLib(), key = 'adm.bulk.' + mode, [text, setText] = useState(() => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } }), [step, setStep] = useState(0), [over, setOver] = useState<Record<number, boolean>>({}), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [copied, setCopied] = useState(false), [test, setTest] = useState<any>(null), f = BULK[mode]!;
  const put = (s: string) => { setText(s); setOver({}); setMsg(''); try { s ? sessionStorage.setItem(key, s) : sessionStorage.removeItem(key); } catch { /* */ } };
  const { rows, err } = useMemo(() => { const p = parse(text), have = new Map(lib.qs.map(q => [signature(q.task), textOf(q.task)])), seen = new Set<string>(); return { err: p.err, rows: p.list.map(x => read(mode, x, have, seen)) }; }, [text, busy ? null : lib.qs, mode]);   // eslint-disable-line react-hooks/exhaustive-deps
  const on = (r: Row, i: number) => !r.errs.length && (over[i] ?? !r.dup), sel = rows.filter(on), bad = rows.filter(r => r.errs.length).length, dups = rows.filter(r => r.dup).length, room = Math.max(0, MAX - count);
  const copy = async () => { const t = template(mode); try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.querySelector('.modalbox')!.append(a); a.select(); document.execCommand('copy'); a.remove(); } setCopied(true); setTimeout(() => setCopied(false), 2500); };
  const go = async () => {
    if (busy) return; setBusy(true); setMsg(''); const ids: string[] = [], left: Row[] = []; let why = '';
    for (const r of sel) { const x = why ? null : await adm('POST', '/questions', { task: r.task, topic: r.topic }); if (x?.ok) ids.push(x.data.id); else { left.push(r); if (x) why = errText(x); } }
    const into = ids.slice(0, room), rest = ids.length - into.length;
    await onDone(into, `${plural(ids.length, 'Frage', 'Fragen')} übernommen.${rest ? ` ${rest} davon nur in der Bibliothek, das Spiel ist mit ${MAX} Fragen voll.` : ''}`); setBusy(false);
    if (left.length) { put(JSON.stringify(left.map(r => ({ topic: r.topic, ...r.task })), null, 2)); return setMsg(`${ids.length} gespeichert, ${left.length} noch offen: ${why} Versuch es noch einmal.`); }
    put(''); onClose();
  };
  if (step === 0) return <Dialog title={`Mehrere Fragen für ${gameLabel(mode)}`} wide onClose={onClose} actions={<button className="btn primary" disabled={!rows.length} onClick={() => setStep(1)}>{rows.length ? `${plural(rows.length, 'Frage', 'Fragen')} prüfen` : 'Prüfen'}</button>}>
    <div className="bulk"><div><b>Fragen als JSON einfügen</b><textarea autoFocus aria-label="Fragen als JSON" spellCheck={false} value={text} onChange={e => put(e.target.value)} placeholder="Hier die Antwort von ChatGPT einfügen" />{err && <p className="bad" role="alert">{err}</p>}</div>
      <div><b>So muss es aussehen</b><button className="btn" onClick={() => void copy()}>{copied ? 'Kopiert' : 'Vorlage für ChatGPT kopieren'}</button><pre>{JSON.stringify([f.example], null, 2)}</pre>{f.rules.map(r => <small className="mut" key={r}>{r}</small>)}</div></div></Dialog>;
  return <><Dialog title="Fragen prüfen" wide onClose={onClose} actions={<><button className="btn" disabled={busy} onClick={() => setStep(0)}>Zurück</button><button className="btn primary" disabled={!sel.length || busy} onClick={() => void go()}>{busy ? 'Wird gespeichert …' : `${plural(sel.length, 'Frage', 'Fragen')} übernehmen`}</button></>}>
    <p className="mut">Sie kommen in dieses Spiel und in die Bibliothek.{bad ? ` ${bad} mit Fehlern ${bad === 1 ? 'wird' : 'werden'} ausgelassen.` : ''}{dups ? ` ${plural(dups, 'mögliches Duplikat ist', 'mögliche Duplikate sind')} abgewählt.` : ''}</p>
    {sel.length > room && <p className="note">Dieses Spiel fasst {MAX} Fragen, {count} sind schon drin. {sel.length - room} {sel.length - room === 1 ? 'landet' : 'landen'} nur in der Bibliothek.</p>}{msg && <p className="bad" role="alert">{msg}</p>}
    <div>{rows.map((r, i) => <div className="bulkrow" key={i}><input type="checkbox" aria-label={`Frage ${i + 1} übernehmen`} disabled={!!r.errs.length || busy} checked={on(r, i)} onChange={e => setOver({ ...over, [i]: e.target.checked })} /><div><b>{i + 1}. {textOf(r.task) || 'Ohne Text'}</b><small>{r.errs.length ? '' : answerOf(r.task)}</small>{r.errs.map(x => <small className="bad" key={x}>{x}</small>)}{r.dup && <small className="dup">{r.dup}</small>}</div>{!r.errs.length && <button className="btn plain" onClick={() => setTest(r.task)}>Ansehen</button>}</div>)}</div>
    </Dialog>{test && <Preview items={[{ task: test, buzzer }]} onClose={() => setTest(null)} />}</>;
}
