// Gemeinsame Bausteine der Verwaltung.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { META, nameOf } from '../tv/meta';
import { Icon } from '../ui/Icon';
import { adm } from './api';

export function useList<T>(path: string, rev: number, deps: unknown[] = []) {
  const [data, setData] = useState<T[]>([]); const [loading, setLoading] = useState(true);
  const load = useCallback(() => adm<T[]>('GET', path).then(r => { if (r.ok) setData(r.data); setLoading(false); }), [path]);
  useEffect(() => { void load(); }, [load, rev, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading, reload: load };
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return <header className="pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="pageact">{children}</div>}</header>;
}
export function SearchBox({ value, onChange, placeholder = 'Suchen' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <div className="searchbox"><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} /></div>;
}
export type BadgeKind = 'ok' | 'warn' | 'muted' | 'info' | 'bad';
export function Badge({ kind = 'muted', children, title }: { kind?: BadgeKind; children: React.ReactNode; title?: string }) { return <span className={`sbadge ${kind}`} title={title}>{children}</span>; }
export function Empty({ title, text, children }: { icon?: string; title: string; text?: string; children?: React.ReactNode }) { return <div className="emptystate"><b>{title}</b>{text && <p>{text}</p>}{children}</div>; }

/** Kachel mit dem Symbol eines Spiels in seiner Farbe. */
export function GameIcon({ mode, size = 40 }: { mode?: string | null; size?: number }) { return <span className="gico" style={{ width: size, height: size, fontSize: size * 0.58, ['--t' as any]: META[mode ?? '']?.tint }}><Icon n={mode ?? 'quest'} /></span>; }
export const gameLabel = (m?: string | null) => (m ? nameOf(m as Mode) : 'Gemischt');

/** Menü „…“: schließt nach Auswahl, bei Klick daneben und mit Escape. */
export function RowMenu({ children, label = 'Weitere Aktionen' }: { children: React.ReactNode; label?: string }) {
  const ref = useRef<HTMLDetailsElement>(null); const [open, setOpen] = useState(false), [up, setUp] = useState(false);
  useEffect(() => { if (!open) return; const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) ref.current?.removeAttribute('open'); }; document.addEventListener('pointerdown', off); document.addEventListener('keydown', off); return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', off); }; }, [open]);
  return <details ref={ref} className={`rowmenu ${up ? 'up' : ''}`} onToggle={e => { setOpen(e.currentTarget.open); setUp(e.currentTarget.getBoundingClientRect().bottom > window.innerHeight - 290); }} onClick={e => { if ((e.target as HTMLElement).closest('div[role=menu] button')) ref.current?.removeAttribute('open'); }}><summary aria-label={label} title={label}><Icon n="more" /></summary><div role="menu">{children}</div></details>;
}

export interface ToastState { text: string; act?: { label: string; run: () => void } }
export function useToast() {
  const [m, setM] = useState<ToastState | null>(null), h = useRef(0);
  const show = useCallback((text: string, act?: ToastState['act']) => { setM({ text, act }); clearTimeout(h.current); h.current = window.setTimeout(() => setM(null), act ? 9000 : 4500); }, []);
  return { msg: m, show, close: () => setM(null) };
}
export function Toast({ msg, close }: { msg: ToastState | null; close?: () => void }) { return msg ? <div className="toast" role="status"><span>{msg.text}</span>{msg.act && <button onClick={() => { msg.act!.run(); close?.(); }}>{msg.act.label}</button>}</div> : null; }

/** Modaler Dialog: Escape schließt den obersten, der Fokus bleibt im Dialog und kehrt danach zurück. */
export function Dialog({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children: React.ReactNode; actions?: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), cb = useRef(onClose); cb.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, el = ref.current!; if (!el.contains(document.activeElement)) el.focus();
    const top = () => { const a = document.querySelectorAll('.modalbox'); return a[a.length - 1] === el; };
    const k = (e: KeyboardEvent) => {
      if (!top()) return; if (e.key === 'Escape') { e.preventDefault(); cb.current(); }
      if (e.key === 'Tab') { const f = Array.from(el.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href],summary')).filter(x => x.offsetParent); if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement); if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    };
    window.addEventListener('keydown', k); return () => { window.removeEventListener('keydown', k); back?.focus?.(); };
  }, []);
  return (
    <div className="modal" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modalbox ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="mhead"><h2>{title}</h2><button className="iconbtn" aria-label="Schließen" onClick={onClose}><Icon n="x" /></button></div>
        <div className="mbody">{children}</div>
        {actions && <div className="mfoot">{actions}</div>}
      </div>
    </div>
  );
}

export interface ConfirmOpts { title: string; text?: React.ReactNode; confirmLabel?: string; danger?: boolean; input?: { label: string; placeholder?: string; value?: string }; /** zweite Möglichkeit; liefert 'alt' */ alt?: string }
/** Rückfrage als Promise: true/Text = bestätigt, 'alt' = zweite Möglichkeit, null = abgebrochen. */
export function useConfirm() {
  const [st, setSt] = useState<{ o: ConfirmOpts; res: (v: string | boolean | null) => void } | null>(null); const [val, setVal] = useState('');
  const ask = useCallback((o: ConfirmOpts) => new Promise<string | boolean | null>(res => { setVal(o.input?.value ?? ''); setSt({ o, res }); }), []);
  const done = (v: string | boolean | null) => { st?.res(v); setSt(null); };
  const node = st && (
    <Dialog title={st.o.title} onClose={() => done(null)} actions={<><button className="btn plain" onClick={() => done(null)}>Abbrechen</button>{st.o.alt && <button className="btn" onClick={() => done('alt')}>{st.o.alt}</button>}<button className={`btn ${st.o.danger ? 'danger' : 'primary'}`} onClick={() => done(st.o.input ? val : true)}>{st.o.confirmLabel ?? 'OK'}</button></>}>
      {st.o.text}
      {st.o.input && <label className="field"><span>{st.o.input.label}</span><input autoFocus value={val} placeholder={st.o.input.placeholder} onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && done(val)} /></label>}
    </Dialog>);
  return { ask, node };
}
export const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
export function Seg<T extends string | number>({ label, v, set, o }: { label: string; v: T; set: (v: T) => void; o: { id: T; t: string; off?: boolean }[] }) { return <div className="field" role="radiogroup" aria-label={label}><span>{label}</span><div className="seg">{o.map(x => <button type="button" role="radio" key={String(x.id)} aria-checked={v === x.id} disabled={x.off} onClick={() => set(x.id)}>{x.t}</button>)}</div></div>; }
export function Switch({ on, set, t, s }: { on: boolean; set: (v: boolean) => void; t: string; s?: string }) { return <button type="button" className="switch" role="switch" aria-checked={on} onClick={() => set(!on)}><i /><span><b>{t}</b>{s && <small>{s}</small>}</span></button>; }
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Solange noch etwas ungespeichert ist, fragt die Navigation nach. */
export const guard = { dirty: false, flush: null as null | (() => Promise<boolean>) };
