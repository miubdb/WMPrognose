// Eingabefelder je Spiel: nur was für dieses Spiel gebraucht wird, in der Reihenfolge, in der man eine Frage erfindet.
import { useEffect, useRef, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { diffZones, type Scene } from '../../../shared/scenes';
import { MapView } from '../ui/MapView';
import { SceneView, sceneVariant } from '../ui/SceneView';
import { Icon } from '../ui/Icon';
import { ScenePair } from './SceneBuilder';
import { Sortable } from './Sortable';
import { Seg, Switch } from './ui';

export function newTask(mode: Mode): any {
  const mc = () => [0, 1, 2].map(() => ({ q: '', options: ['', '', '', ''], correct: 0 }));
  switch (mode) {
    case 'geo': return { mode, prompt: '', map: 'world', answer: { lat: '', lon: '', label: '' }, seconds: 60, points: 250, explain: '' };
    case 'rank': return { mode, prompt: '', topLabel: '', bottomLabel: '', items: [0, 1, 2, 3, 4].map(() => ({ text: '', value: '' })), order: [2, 4, 0, 3, 1], secondsPerItem: 12, points: 250, variant: 'sort', explain: '' };
    case 'estimate': return { mode, prompt: '', unit: '', answer: '', seconds: 45, betSeconds: 30, points: 300, bets: [0, 100, 200], explain: '' };
    case 'glitch': return { mode, prompt: 'Was hat sich verändert?', viewPrompt: 'Merk dir das Bild!', scene: '', viewSeconds: 12, seconds: 25, points: 250, explain: '' };
    case 'match': return { mode, prompt: '', pairs: [0, 1, 2, 3, 4, 5].map(() => ({ left: '', right: '' })), order: [2, 4, 0, 5, 1, 3], seconds: 60, points: 300, explain: '' };
    case 'vote': return { mode, prompt: '', seconds: 45, points: 100, explain: '' };
    case 'pixel': return { mode, prompt: 'Was ist auf dem Bild zu sehen?', answer: '', accept: [], levels: [], levelSeconds: 6, explain: '' };
    case 'duel': return { mode, prompt: '', questions: mc(), seconds: 20, explain: '' };
    case 'arena': return { mode, prompt: '', questions: mc(), seconds: 20, explain: '' };
    case 'sound': return { mode, prompt: 'Was hörst du?', answer: '', accept: [], audio: '', audio2: '', hint: '', playSeconds: 15, explain: '' };
    case 'timeline': return { mode, prompt: '', anchors: [0, 1, 2, 3].map(() => ({ year: '', label: '' })), answerYear: '', answerLabel: '', seconds: 40, explain: '' };
    case 'panic': return { mode, prompt: '', code: '', clues: ['', '', '', ''], seconds: 90, explain: '' };
    case 'impostor': return { mode, prompt: '', word: '', accept: [], seconds: 40, voteSeconds: 45, explain: '' };
    case 'bluff': return { mode, prompt: '', answer: '', accept: [], seconds: 45, pickSeconds: 30, points: 200, bluffPoints: 100, explain: '' };
    case 'corridor': return { mode, prompt: '', unit: '', answer: '', seconds: 45, points: 300, explain: '' };
    case 'twist': return { mode, prompt: 'Welcher bekannte Titel steckt dahinter?', twisted: '', answer: '', accept: [], seconds: 40, points: 300, explain: '' };
    case 'link': return { mode, prompt: 'Was oder wer wird gesucht?', clues: ['', '', '', ''], answer: '', accept: [], clueSeconds: 20, points: 300, explain: '' };
    case 'hilo': return { mode, variant: 'compare', prompt: '', unit: '', asof: '', lowLabel: '', highLabel: '', items: [0, 1, 2, 3, 4, 5].map(() => ({ name: '', value: '' })), seconds: 20, points: 100, explain: '' };
    default: return { mode: 'unique', prompt: '', closed: false, placeholder: 'Deine Antwort', valid: [], seconds: 45, pointsUnique: 300, pointsShared: 0, explain: '' };
  }
}

async function loadImg(file: File) { const url = URL.createObjectURL(file), img = new Image(); try { await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; }); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); } }
const board = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
/** Bild auf ein Quadrat einpassen und in fünf Verpixelungsstufen umrechnen (direkt im Browser). */
async function makePixelLevels(file: File): Promise<string[]> {
  const S = 480, img = await loadImg(file), src = board(S), c = src.getContext('2d')!; c.fillStyle = '#1a1f3a'; c.fillRect(0, 0, S, S); const k = Math.min(S / img.width, S / img.height); c.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k);
  return [6, 10, 18, 40, 0].map(n => { const o = board(S), oc = o.getContext('2d')!; if (!n) { oc.drawImage(src, 0, 0); return o.toDataURL('image/jpeg', 0.85); } const t = board(n); t.getContext('2d')!.drawImage(src, 0, 0, n, n); oc.imageSmoothingEnabled = false; oc.drawImage(t, 0, 0, S, S); return o.toDataURL('image/png'); });
}
async function smallImage(file: File) { const S = 420, img = await loadImg(file), c = board(S), k = Math.max(S / img.width, S / img.height); c.getContext('2d')!.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k); return c.toDataURL('image/jpeg', 0.82); }
/** Bild im eigenen Seitenverhältnis verkleinern. */
async function fitImage(file: File) { const img = await loadImg(file), k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); let q = 0.85, u = c.toDataURL('image/jpeg', q); while (u.length > 650_000 && q > 0.3) u = c.toDataURL('image/jpeg', q -= 0.15); return u; }
/** Große Aufnahmen: die ersten 30 Sekunden als WAV (mono, 22 kHz) behalten. */
async function clipAudio(file: File) {
  const R = 22050, ac = new AudioContext(), src = await ac.decodeAudioData(await file.arrayBuffer()); void ac.close(); const len = Math.floor(Math.min(30, src.duration) * R), off = new OfflineAudioContext(1, len, R), n = off.createBufferSource(); n.buffer = src; n.connect(off.destination); n.start();
  const pcm = (await off.startRendering()).getChannelData(0), b = new DataView(new ArrayBuffer(44 + len * 2)), w = (o: number, s: string) => [...s].forEach((x, i) => b.setUint8(o + i, x.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + len * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, R, true); b.setUint32(28, R * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, len * 2, true); for (let i = 0; i < len; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return readDataUri(new File([b.buffer as ArrayBuffer], 'a.wav', { type: 'audio/wav' }));
}
const readDataUri = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
/** Mehrzeilige Liste, bei der halbfertige Zeilen beim Tippen erhalten bleiben. */
function Lines({ v, set, rows = 2, ph, label }: { v: string[]; set: (l: string[]) => void; rows?: number; ph?: string; label: string }) {
  const [t, setT] = useState(v.join('\n')), mine = useRef(v); useEffect(() => { if (mine.current !== v) { mine.current = v; setT(v.join('\n')); } }, [v]);
  return <textarea aria-label={label} rows={rows} value={t} placeholder={ph} onChange={e => { setT(e.target.value); const l = e.target.value.split('\n'); mine.current = l; set(l); }} />;
}
const Accept = ({ task, set }: F) => <Field label="Auch richtig" hint="Andere Schreibweisen, eine je Zeile. Tippfehler werden ohnehin verziehen."><Lines label="Auch richtig" v={task.accept ?? []} set={l => set({ accept: l })} /></Field>;
const at = <T,>(a: T[], i: number, p: Partial<T> | T): T[] => a.map((x, j) => (j === i ? (typeof x === 'object' ? { ...x, ...(p as object) } : p) as T : x));

interface F { task: any; set: (p: any) => void }
export interface FormProps extends F { scenes: Scene[]; onNewScene: () => void; onErr: (m: string) => void }
const PROMPT: Partial<Record<Mode, [string, string]>> = {
  geo: ['Welchen Ort sollen sie finden?', 'z. B. Wo steht der Eiffelturm?'], rank: ['Was soll sortiert werden?', 'z. B. Sortiere diese Tiere nach Gewicht'], match: ['Was gehört zusammen?', 'z. B. Welche Hauptstadt gehört zu welchem Land?'], estimate: ['Frage', 'z. B. Wie viele Stufen hat der Eiffelturm?'], corridor: ['Frage', 'z. B. Wie hoch ist der Kölner Dom?'],
  unique: ['Frage mit vielen richtigen Antworten', 'z. B. Nenne ein Land in Südamerika'], bluff: ['Frage mit überraschender Antwort', 'z. B. Was ist in Alaska vom Flugzeug aus verboten?'], timeline: ['Welches Ereignis wird gesucht?', 'z. B. Wann ging YouTube online?'], vote: ['Wer von uns …?', 'z. B. Wer von uns würde als Erster im Dschungelcamp aufgeben?'], duel: ['Thema', 'z. B. Film und Fernsehen'], arena: ['Thema', 'z. B. Weltall'],
  panic: ['Titel des Rätsels', 'z. B. Der Tresor im Keller'], impostor: ['Thema', 'z. B. In der Küche'], hilo: ['Was wird verglichen?', 'z. B. Welcher Fluss ist länger?'],
};
/** Fragetext steht in den Einstellungen, weil der Standard fast immer passt. */
const FIXED: Mode[] = ['link', 'pixel', 'sound', 'twist', 'glitch'];

export function TaskForm(p: FormProps) {
  const { task, set } = p, m = task.mode as Mode, q = PROMPT[m], C = FORMS[m];
  return <>{q && <Field label={q[0]}><textarea autoFocus rows={2} value={task.prompt} maxLength={300} placeholder={q[1]} onChange={e => set({ prompt: e.target.value })} /></Field>}{C && <C {...p} />}
    <Field label="Dazu erzählen (freiwillig)" hint="Ein Satz, der nach der Auflösung auf dem Fernseher steht."><textarea rows={2} value={task.explain} maxLength={500} onChange={e => set({ explain: e.target.value })} /></Field></>;
}

const FORMS: Partial<Record<Mode, (p: FormProps) => React.ReactNode>> = {
  geo: ({ task, set }) => { const a = task.answer, ok = a.lat !== '' && a.lon !== '' && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lon)); return <>
    <Field label="Name des Ortes"><input value={a.label} maxLength={80} placeholder="z. B. Paris, Frankreich" onChange={e => set({ answer: { ...a, label: e.target.value } })} /></Field>
    <Seg label="Karte" v={task.map} set={map => set({ map })} o={[{ id: 'world', t: 'Welt' }, { id: 'europe', t: 'Europa' }, { id: 'germany', t: 'Deutschland' }]} />
    <MapView key={task.map} kind={task.map} mode="pick" pin={ok ? { lat: Number(a.lat), lon: Number(a.lon) } : null} onPin={ll => set({ answer: { ...a, lat: Math.round(ll.lat * 1e4) / 1e4, lon: Math.round(ll.lon * 1e4) / 1e4 } })} className="adminmap" />
    <p className="mut">{ok ? 'Der Pin lässt sich verschieben.' : 'Klick auf die Karte, um den richtigen Ort zu setzen.'}</p></>; },

  rank: ({ task, set }) => <><div className="two"><Field label="Oben steht"><input value={task.topLabel} maxLength={40} placeholder="z. B. am schwersten" onChange={e => set({ topLabel: e.target.value })} /></Field><Field label="Unten steht"><input value={task.bottomLabel} maxLength={40} placeholder="z. B. am leichtesten" onChange={e => set({ bottomLabel: e.target.value })} /></Field></div>
    <Rows label="Fünf Begriffe in der richtigen Reihenfolge" items={task.items} onMove={items => set({ items })} render={(it: any, i) => <><b className="no">{i + 1}</b><input aria-label={`Begriff ${i + 1}`} value={it.text} placeholder="Begriff" maxLength={60} onChange={e => set({ items: at(task.items, i, { text: e.target.value }) })} /><input className="val" aria-label={`Wert ${i + 1}`} value={it.value ?? ''} placeholder="Wert, z. B. 6 t" maxLength={30} onChange={e => set({ items: at(task.items, i, { value: e.target.value }) })} /></>} />
    <p className="mut">Für die Spieler werden die Karten automatisch gemischt.</p></>,

  match: ({ task, set }) => <div className="field"><span>Sechs Paare</span>{task.pairs.map((p: any, i: number) => <div className="pair" key={i}><input aria-label={`Paar ${i + 1} links`} value={p.left} maxLength={50} placeholder={i ? '' : 'z. B. Frankreich'} onChange={e => set({ pairs: at(task.pairs, i, { left: e.target.value }) })} /><Icon n="link" /><input aria-label={`Paar ${i + 1} rechts`} value={p.right} maxLength={50} placeholder={i ? '' : 'z. B. Paris'} onChange={e => set({ pairs: at(task.pairs, i, { right: e.target.value }) })} /></div>)}<small>Die rechte Seite wird für die Spieler automatisch gemischt.</small></div>,

  estimate: p => <NumberAnswer {...p} />, corridor: p => <NumberAnswer {...p} />,

  link: ({ task, set, onErr }) => <><Field label="Gesucht wird"><input autoFocus value={task.answer} maxLength={80} placeholder="z. B. Titanic" onChange={e => set({ answer: e.target.value })} /></Field>
    <div className="field"><span>Vier Hinweise, vom schwersten zum leichtesten</span>{task.clues.map((c: string, i: number) => <div className="line" key={i}><b className="no" title="Punkte beim Lösen mit diesem Hinweis">{[300, 225, 150, 75][i]}</b><textarea rows={1} aria-label={`Hinweis ${i + 1}`} maxLength={220} value={c} placeholder={['sehr schwer', 'schwer', 'machbar', 'leicht'][i]} onChange={e => set({ clues: at(task.clues, i, e.target.value as any) })} /></div>)}</div><Accept task={task} set={set} />
    <Field label="Lösungsbild (freiwillig)" hint="Erscheint bei der Auflösung am Fernseher."><div className="line"><input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; if (f) try { set({ image: await fitImage(f) }); } catch { onErr('Dieses Bild lässt sich nicht lesen. JPG, PNG und WebP funktionieren.'); } }} />{task.image && <><img className="solimg" src={task.image} alt="Lösungsbild" /><button type="button" className="iconbtn" aria-label="Lösungsbild entfernen" onClick={() => set({ image: undefined })}><Icon n="x" /></button></>}</div></Field></>,

  twist: ({ task, set }) => <><Field label="Das Original"><input autoFocus value={task.answer} maxLength={80} placeholder="z. B. Fast & Furious" onChange={e => set({ answer: e.target.value })} /></Field><Field label="Ins Gegenteil verdreht"><input value={task.twisted} maxLength={200} placeholder="z. B. Langsam & Gelassen" onChange={e => set({ twisted: e.target.value })} /></Field><Accept task={task} set={set} /></>,

  pixel: ({ task, set, onErr }) => <><Field label="Bild" hint="Eigene oder frei nutzbare Bilder. Die Verpixelung entsteht automatisch."><input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { set({ levels: await makePixelLevels(f) }); } catch { onErr('Dieses Bild lässt sich nicht lesen. JPG, PNG und WebP funktionieren.'); } }} /></Field>
    {task.levels?.[4] && <div className="pixthumbs">{task.levels.map((l: string, i: number) => <img key={i} src={l} alt={`Stufe ${i + 1}`} />)}</div>}<Field label="Was ist zu sehen?"><input value={task.answer} maxLength={80} onChange={e => set({ answer: e.target.value })} /></Field><Accept task={task} set={set} /></>,

  sound: ({ task, set, onErr }) => <>{(['audio', 'audio2'] as const).map(k => <Field key={k} label={k === 'audio' ? 'Geräusch' : 'Zweites Hören (freiwillig)'} hint={k === 'audio' ? 'MP3, WAV oder M4A vom Computer. Von großen Dateien werden die ersten 30 Sekunden übernommen.' : 'Zum Beispiel eine längere oder deutlichere Aufnahme.'}><div className="line"><input type="file" accept="audio/*" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { set({ [k]: f.size > 1_400_000 || !f.type.startsWith('audio/') ? await clipAudio(f) : await readDataUri(f) }); } catch { onErr('Diese Audiodatei lässt sich nicht lesen. MP3 und WAV funktionieren.'); } }} />{task[k] && <audio controls src={task[k]} />}{task[k] && k === 'audio2' && <button type="button" className="iconbtn" aria-label="Aufnahme entfernen" onClick={() => set({ audio2: '' })}><Icon n="x" /></button>}</div></Field>)}
    <Field label="Was ist zu hören?"><input value={task.answer} maxLength={80} onChange={e => set({ answer: e.target.value })} /></Field><Field label="Hinweis für den dritten Versuch"><input value={task.hint} maxLength={160} placeholder="z. B. Steht in jeder Küche" onChange={e => set({ hint: e.target.value })} /></Field><Accept task={task} set={set} /></>,

  duel: p => <Quiz {...p} />, arena: p => <Quiz {...p} />,

  timeline: ({ task, set }) => <><div className="two"><Field label="Jahr des Ereignisses"><input inputMode="numeric" value={task.answerYear} placeholder="z. B. 2005" onChange={e => set({ answerYear: e.target.value })} /></Field><Field label="Kurzname für die Auflösung"><input value={task.answerLabel} maxLength={80} placeholder="z. B. YouTube geht online" onChange={e => set({ answerLabel: e.target.value })} /></Field></div>
    <div className="field"><span>Vier bekannte Ereignisse zum Einordnen</span>{task.anchors.map((a: any, i: number) => <div className="line" key={i}><input className="year" inputMode="numeric" aria-label={`Jahr ${i + 1}`} placeholder="Jahr" value={a.year} onChange={e => set({ anchors: at(task.anchors, i, { year: e.target.value }) })} /><input aria-label={`Ereignis ${i + 1}`} placeholder="Ereignis" value={a.label} maxLength={60} onChange={e => set({ anchors: at(task.anchors, i, { label: e.target.value }) })} /></div>)}<small>Vom ältesten zum neuesten.</small></div></>,

  panic: ({ task, set }) => <><Field label="Dreistelliger Code"><input className="year" inputMode="numeric" maxLength={3} value={task.code} onChange={e => set({ code: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></Field>
    <div className="field"><span>Hinweise</span>{task.clues.map((c: string, i: number) => <div className="line" key={i}><b className="no">{i + 1}</b><input aria-label={`Hinweis ${i + 1}`} value={c} maxLength={200} placeholder={['z. B. Die erste Ziffer ist doppelt so groß wie die letzte', '', ''][i]} onChange={e => set({ clues: at(task.clues, i, e.target.value as any) })} />{task.clues.length > 3 && <button type="button" className="iconbtn" aria-label={`Hinweis ${i + 1} entfernen`} onClick={() => set({ clues: task.clues.filter((_: string, j: number) => j !== i) })}><Icon n="x" /></button>}</div>)}
      {task.clues.length < 8 && <button type="button" className="btn plain" onClick={() => set({ clues: [...task.clues, ''] })}><Icon n="plus" />Hinweis</button>}<small>Jeder Spieler bekommt nur einen Teil. Zusammen müssen sie genau einen Code ergeben.</small></div></>,

  impostor: ({ task, set }) => <><Field label="Geheimes Wort"><input value={task.word} maxLength={40} placeholder="z. B. Toaster" onChange={e => set({ word: e.target.value })} /></Field><Accept task={task} set={set} /></>,
  bluff: ({ task, set }) => <><Field label="Die echte Antwort" hint="Kurz und so überraschend, dass sie selbst wie eine Lüge klingt."><input value={task.answer} maxLength={60} onChange={e => set({ answer: e.target.value })} /></Field><Accept task={task} set={set} /></>,

  unique: ({ task, set }) => { const v = task.valid as { name: string; variants?: string[] }[]; return <><Field label="Gültige Antworten" hint="Eine je Zeile. Andere Schreibweisen mit Komma dahinter: USA, Vereinigte Staaten, Amerika"><UniqueList v={v} set={valid => set({ valid })} /></Field>
    <Switch on={!!task.closed} set={closed => set({ closed })} t="Die Liste ist vollständig" s="Alles andere zählt dann automatisch als falsch. Sonst entscheidest du während der Show." /></>; },

  hilo: ({ task, set, onErr }) => <><Seg label="Spielweise" v={task.variant} set={variant => set({ variant })} o={[{ id: 'compare', t: 'Höher oder niedriger' }, { id: 'place', t: 'Karten einordnen' }]} />
    <p className="mut">{task.variant === 'compare' ? 'Alle tippen gleichzeitig, ob die nächste Karte höher oder niedriger liegt. Gespielt wird in deiner Reihenfolge.' : 'Reihum legt jeder eine Karte an die richtige Stelle. Die erste Karte liegt schon da.'}</p>
    <div className="two"><Field label="Einheit"><input value={task.unit} maxLength={24} placeholder="z. B. km" onChange={e => set({ unit: e.target.value })} /></Field><Field label="Stand der Zahlen (freiwillig)"><input value={task.asof ?? ''} maxLength={60} placeholder="z. B. Ende 2024" onChange={e => set({ asof: e.target.value })} /></Field></div>
    <Rows label="Karten" items={task.items} onMove={items => set({ items })} render={(it: any, i) => <><label className="cardimg" title="Bild hinzufügen">{it.image ? <img src={it.image} alt="" /> : <Icon n="img" />}<input type="file" accept="image/*" aria-label={`Bild für Karte ${i + 1}`} onChange={async e => { const f = e.target.files?.[0]; if (f) try { set({ items: at(task.items, i, { image: await smallImage(f) }) }); } catch { onErr('Dieses Bild lässt sich nicht lesen.'); } }} /></label><input aria-label={`Karte ${i + 1}`} value={it.name} placeholder={i ? '' : 'z. B. Rhein'} maxLength={48} onChange={e => set({ items: at(task.items, i, { name: e.target.value }) })} /><input className="val" inputMode="decimal" aria-label={`Zahl ${i + 1}`} value={it.value} placeholder={i ? '' : '1233'} onChange={e => set({ items: at(task.items, i, { value: e.target.value }) })} />{task.items.length > 2 && <button type="button" className="iconbtn" aria-label={`Karte ${i + 1} entfernen`} onClick={() => set({ items: task.items.filter((_: any, j: number) => j !== i) })}><Icon n="x" /></button>}</>} />
    {task.items.length < 14 && <button type="button" className="btn plain" onClick={() => set({ items: [...task.items, { name: '', value: '' }] })}><Icon n="plus" />Karte</button>}</>,

  glitch: ({ task, set, scenes, onNewScene }) => { const s = scenes.find(x => x.id === task.scene); return <div className="field"><span>Welches Bild verändert sich?</span><div className="scenegrid"><button type="button" className="scenecard new" onClick={onNewScene}><Icon n="plus" /><span>Neues Bild bauen</span></button>{scenes.map(x => <button key={x.id} type="button" aria-pressed={task.scene === x.id} className="scenecard" onClick={() => set({ scene: x.id })}><SceneView scene={sceneVariant(x, 'a')} className="scenemini" /><span>{x.title}</span></button>)}</div>
    {s && <><ScenePair scene={s} /><small>{diffZones(s).length === 1 ? 'Eine Stelle ist anders.' : `${diffZones(s).length} Stellen sind anders, jede zählt als Treffer.`}</small></>}</div>; },
};

function NumberAnswer({ task, set }: F) { return <div className="two"><Field label="Richtige Zahl"><input inputMode="decimal" value={task.answer} onChange={e => set({ answer: e.target.value })} /></Field><Field label="Einheit"><input value={task.unit} maxLength={30} placeholder="z. B. Meter" onChange={e => set({ unit: e.target.value })} /></Field></div>; }
function Quiz({ task, set }: F) {
  return <>{task.questions.map((q: any, i: number) => <fieldset key={i}><legend>{task.mode === 'arena' ? ['Leichte Frage', 'Mittlere Frage', 'Schwere Frage'][i] : `Frage ${i + 1}`}</legend><input aria-label={`Frage ${i + 1}`} value={q.q} maxLength={200} placeholder="Frage" onChange={e => set({ questions: at(task.questions, i, { q: e.target.value }) })} />
    <div className="mc">{q.options.map((o: string, k: number) => <div key={k} className={Number(q.correct) === k ? 'on' : ''}><button type="button" role="radio" aria-checked={Number(q.correct) === k} aria-label={`Antwort ${'ABCD'[k]} ist richtig`} title="Als richtig markieren" onClick={() => set({ questions: at(task.questions, i, { correct: k }) })}>{Number(q.correct) === k ? <Icon n="check" /> : 'ABCD'[k]}</button><input aria-label={`Antwort ${'ABCD'[k]}`} value={o} maxLength={60} placeholder={k ? '' : 'Antwort'} onChange={e => set({ questions: at(task.questions, i, { options: q.options.map((y: string, l: number) => (l === k ? e.target.value : y)) }) })} /></div>)}</div></fieldset>)}<p className="mut">Der Buchstabe markiert die richtige Antwort.</p></>;
}
function UniqueList({ v, set }: { v: { name: string; variants?: string[] }[]; set: (v: { name: string; variants: string[] }[]) => void }) {
  const [l, setL] = useState(() => v.map(x => [x.name, ...(x.variants ?? [])].filter(Boolean).join(', ')).filter(Boolean));
  return <Lines label="Gültige Antworten" rows={9} v={l} ph={'Brasilien\nArgentinien\nPeru'} set={x => { setL(x); set(x.map(r => r.split(',').map(y => y.trim()).filter(Boolean)).filter(r => r.length).map(([name, ...variants]) => ({ name, variants }))); }} />;
}
/** Zeilen mit Ziehgriff; behält beim Verschieben die Eingaben. */
function Rows<T extends object>({ label, items, onMove, render }: { label: string; items: T[]; onMove: (i: T[]) => void; render: (t: T, i: number) => React.ReactNode }) {
  return <div className="field"><span>{label}</span><Sortable items={items.map((it, i) => ({ it, i }))} keyOf={x => String(x.i)} label="Zeile" onMove={(f, t) => { const a = items.slice(), [m] = a.splice(f, 1); a.splice(t, 0, m); onMove(a); }} render={(x, h) => <div className="line">{h}{render(x.it, x.i)}</div>} /></div>;
}

/** Zeit, Punkte und Texte, deren Vorgaben fast immer passen. */
export function MoreForm({ task, set }: F) {
  const m = task.mode as Mode, n = (label: string, k: string) => <Field key={k} label={label}><input inputMode="numeric" value={task[k]} onChange={e => set({ [k]: e.target.value })} /></Field>;
  const N: Partial<Record<Mode, [string, string][]>> = { geo: [['Sekunden', 'seconds'], ['Punkte', 'points']], rank: [['Sekunden je Begriff', 'secondsPerItem'], ['Punkte', 'points']], estimate: [['Sekunden zum Schätzen', 'seconds'], ['Sekunden zum Setzen', 'betSeconds'], ['Punkte', 'points']], glitch: [['Sekunden zum Merken', 'viewSeconds'], ['Sekunden zum Suchen', 'seconds'], ['Punkte', 'points']], match: [['Sekunden', 'seconds']], vote: [['Sekunden', 'seconds'], ['Punkte', 'points']], pixel: [['Sekunden je Stufe', 'levelSeconds']], duel: [['Sekunden je Frage', 'seconds']], arena: [['Sekunden je Frage', 'seconds']], sound: [['Sekunden je Versuch', 'playSeconds']], timeline: [['Sekunden', 'seconds']], panic: [['Sekunden', 'seconds']], impostor: [['Sekunden für Hinweise', 'seconds'], ['Sekunden zum Abstimmen', 'voteSeconds']], bluff: [['Sekunden zum Erfinden', 'seconds'], ['Sekunden zum Raten', 'pickSeconds'], ['Punkte fürs Erkennen', 'points'], ['Punkte je Hereingefallenem', 'bluffPoints']], corridor: [['Sekunden', 'seconds'], ['Höchstpunkte', 'points']], twist: [['Sekunden', 'seconds'], ['Höchstpunkte', 'points']], link: [['Sekunden je Hinweis', 'clueSeconds']], hilo: [['Sekunden je Karte', 'seconds'], ['Punkte je Karte', 'points']], unique: [['Sekunden', 'seconds'], ['Punkte', 'pointsUnique']] };
  return <>{FIXED.includes(m) && <Field label="Frage auf dem Fernseher"><input value={task.prompt} maxLength={200} onChange={e => set({ prompt: e.target.value })} /></Field>}
    {m === 'glitch' && <Field label="Text beim Merken"><input value={task.viewPrompt} maxLength={120} onChange={e => set({ viewPrompt: e.target.value })} /></Field>}
    {m === 'rank' && <Seg label="Spielweise" v={task.variant === 'sort' ? 'sort' : 'sequence'} set={variant => set({ variant })} o={[{ id: 'sort', t: 'Alle fünf Karten sortieren' }, { id: 'sequence', t: 'Blind Rank: eine nach der anderen' }]} />}
    {m === 'hilo' && <div className="two"><Field label="Statt „niedriger“"><input value={task.lowLabel ?? ''} maxLength={24} placeholder="z. B. kürzer" onChange={e => set({ lowLabel: e.target.value })} /></Field><Field label="Statt „höher“"><input value={task.highLabel ?? ''} maxLength={24} placeholder="z. B. länger" onChange={e => set({ highLabel: e.target.value })} /></Field></div>}
    {m === 'unique' && <Field label="Text im Antwortfeld"><input value={task.placeholder} maxLength={40} onChange={e => set({ placeholder: e.target.value })} /></Field>}
    {m === 'vote' && <Field label="Zusätzliche Person zur Wahl (freiwillig)" hint="Zum Beispiel der Showmaster."><input value={task.candidate ?? ''} maxLength={40} onChange={e => set({ candidate: e.target.value })} /></Field>}
    <div className="nums">{(N[m] ?? []).map(([l, k]) => n(l, k))}</div>
    {m === 'geo' && <div className="two"><Field label="Breitengrad"><input inputMode="decimal" value={task.answer.lat} onChange={e => set({ answer: { ...task.answer, lat: e.target.value } })} /></Field><Field label="Längengrad"><input inputMode="decimal" value={task.answer.lon} onChange={e => set({ answer: { ...task.answer, lon: e.target.value } })} /></Field></div>}
    {m !== 'vote' && <Switch on={!!task.practice} set={practice => set({ practice })} t="Als Probe spielen" s="Zum Aufwärmen am Anfang eines Spiels, ohne Punkte." />}</>;
}
