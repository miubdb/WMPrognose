// Vorschau einer Frage mit der echten Spiel-Engine und den echten Bildschirmen (Fernseher und Handy). Es wird kein Raum angelegt.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BuzzerOpts, View } from '../../../shared/types';
import { TvStill } from '../tv/Tv';
import { previewTask } from '../tv/Stages';
import { PhoneRound } from '../phone/Modes';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { Dialog, Seg } from './ui';
import { HostStill } from '../host/Host';
import { sampleOf } from './sample';

interface Frame { label: string; tv: View; player: View; host: View }
export interface PreviewItem { task: any; title?: string; buzzer?: BuzzerOpts }
const short = (l: string) => l.replace(/\s*\(.*\)|\s*–.*$/g, '');

function Phone({ f }: { f: Frame }) {
  const room = useMemo(() => 'preview-' + Math.random().toString(36).slice(2), [f]);
  return <div className="phoneframe"><div className="ph" inert><PhoneRound key={room} view={f.player} round={f.player.round!} act={async () => ({ reqId: '', ok: true })} serverNow={() => f.player.now} room={room} pid={f.player.me!.id} /></div></div>;
}
type Side = 'tv' | 'player' | 'host';
const SIDES: { id: Side; t: string }[] = [{ id: 'tv', t: 'Fernseher' }, { id: 'player', t: 'Spieler' }, { id: 'host', t: 'Moderator' }];
const HostPhone = ({ f }: { f: Frame }) => <div className="phoneframe" inert><HostStill view={f.host} /></div>;
function useFrames(task: any, buzzer: BuzzerOpts | undefined, wait: number) {
  const [res, setRes] = useState<any>(null), [err, setErr] = useState(''), n = useRef(0), key = JSON.stringify([task, buzzer]);
  useEffect(() => { const id = ++n.current, h = setTimeout(async () => { const r = await adm('POST', '/preview', { task, meta: buzzer?.on ? { buzzer } : {} }); if (id !== n.current) return; setErr(r.ok ? '' : errText(r)); if (r.ok) { previewTask.task = task; setRes(r.data); } }, wait); return () => clearTimeout(h); }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps
  return { res, err };
}
function Steps({ frames, i, set }: { frames: Frame[]; i: number; set: (i: number) => void }) {
  return <div className="psteps"><button className="iconbtn" aria-label="Vorheriger Schritt" disabled={i === 0} onClick={() => set(i - 1)}><Icon n="back" /></button><span aria-live="polite"><b>{short(frames[i].label)}</b> <small>{i + 1} von {frames.length}</small></span><button className="iconbtn" aria-label="Nächster Schritt" disabled={i === frames.length - 1} onClick={() => set(i + 1)}><Icon n="play" /></button></div>;
}

/** Klick auf den Fernseher zeigt ihn so groß wie das Fenster. Esc schließt nur die große Ansicht, Pfeiltasten blättern. */
function BigTv({ frames, i, set }: { frames: Frame[]; i: number; set: (i: number) => void }) {
  const [on, setOn] = useState(false), cur = useRef(i); cur.current = i;
  useEffect(() => {
    if (!on) return; const k = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (e.key !== 'Escape' && !d) return; e.preventDefault(); e.stopImmediatePropagation(); if (!d) setOn(false); else set(Math.max(0, Math.min(frames.length - 1, cur.current + d))); };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, [on, frames, set]);
  return <><button type="button" className="tvzoom" aria-label="Fernsehbild groß anzeigen" onClick={() => setOn(true)}><TvStill view={frames[i].tv} /><span><Icon n="full" />Groß anzeigen</span></button>
    {on && createPortal(<div className="ad bigtv" role="dialog" aria-modal="true" aria-label="Fernsehbild"><div className="bigbar"><Steps frames={frames} i={i} set={set} /><button className="iconbtn" autoFocus aria-label="Schließen" onClick={() => setOn(false)}><Icon n="x" /></button></div><div className="bigbox"><TvStill view={frames[i].tv} /></div></div>, document.body)}</>;
}

/** Läuft neben dem Frageneditor mit und bleibt beim zuletzt gültigen Stand, solange noch etwas fehlt. */
export function LivePreview({ task, problems }: { task: any; problems: string[] }) {
  const ok = problems.length === 0, last = useRef<any>(null), demo = useMemo(() => (ok ? null : sampleOf(task)), [ok, task]); if (ok) last.current = task; else if (demo) last.current = demo;
  return <aside className="live" aria-label="Vorschau">{last.current ? <LiveFrames task={last.current} stale={!ok && !demo} /> : <div className="livewait"><Icon n="tv" /><b>Hier erscheint deine Frage</b><p>Sobald alles Nötige ausgefüllt ist, siehst du sie so wie auf dem Fernseher und dem Handy.</p></div>}
    {!ok && demo && <p className="mut">Wo noch etwas fehlt, steht Beispieltext.</p>}{!ok && <div className="todo"><b>Noch nötig</b><ul>{problems.map(p => <li key={p}>{p}</li>)}</ul></div>}</aside>;
}
function LiveFrames({ task, stale }: { task: any; stale: boolean }) {
  const [side, setSide] = useState<Side>('tv'), { res, err } = useFrames(task, undefined, 450), [i, setI] = useState(1), frames: Frame[] = res?.frames ?? [], f = frames[Math.min(i, frames.length - 1)];
  if (!f) return <div className="livewait"><p>{err || 'Vorschau wird erstellt …'}</p></div>;
  return <div className={stale ? 'stale' : ''}><Steps frames={frames} i={Math.min(i, frames.length - 1)} set={setI} /><Seg label="Ansicht" v={side} set={setSide} o={SIDES} />{side === 'tv' ? <BigTv frames={frames} i={Math.min(i, frames.length - 1)} set={setI} /> : side === 'player' ? <Phone f={f} /> : <HostPhone f={f} />}</div>;
}

/** Fragen in Ruhe durchspielen: Schritt für Schritt, auf Wunsch gleich mehrere hintereinander. */
export function Preview({ items, start = 0, onClose }: { items: PreviewItem[]; start?: number; onClose: () => void }) {
  const [n, setN] = useState(start), [side, setSide] = useState<Side>('player'), [i, setI] = useState(0), it = items[n], { res, err } = useFrames(it.task, it.buzzer, 0), frames: Frame[] = res?.frames ?? [], f = frames[Math.min(i, frames.length - 1)];
  const go = (d: number) => { setN(n + d); setI(0); }, last = i >= frames.length - 1;
  return (
    <Dialog title={it.title ?? 'Frage testen'} wide onClose={onClose} actions={<>{items.length > 1 && <span className="grow">Frage {n + 1} von {items.length}</span>}{n > 0 && <button className="btn plain" onClick={() => go(-1)}>Vorige Frage</button>}
      {!last ? <button className="btn primary" disabled={!f} onClick={() => setI(i + 1)}>Weiter</button> : n < items.length - 1 ? <button className="btn primary" onClick={() => go(1)}>Nächste Frage</button> : <button className="btn primary" onClick={onClose}>Fertig</button>}</>}>
      {err && <p className="bad" role="alert">{err}</p>}{!f && !err && !res && <p className="mut">Vorschau wird erstellt …</p>}
      {res && !res.ok && <div className="todo"><b>Die Frage ist noch nicht vollständig</b><ul>{res.problems.map((p: string) => <li key={p}>{p}</li>)}</ul></div>}
      {f && <><Steps frames={frames} i={Math.min(i, frames.length - 1)} set={setI} /><div className="prevgrid"><div><BigTv frames={frames} i={Math.min(i, frames.length - 1)} set={setI} />
        {last && <table className="pts"><tbody>{res.scores.map((s: any) => <tr key={s.name}><td>{s.name}</td><td>{s.points > 0 ? '+' : ''}{s.points}</td><td>{s.label}</td></tr>)}</tbody></table>}</div><div><Seg label="Handy" v={side} set={setSide} o={SIDES.slice(1)} />{side === 'host' ? <HostPhone f={f} /> : <Phone f={f} />}</div></div>
        <p className="mut">Vier erfundene Mitspieler geben Beispielantworten: Anna sehr gut, Ben mittel, Cem schwach, Dana gar nicht.</p></>}
    </Dialog>
  );
}
