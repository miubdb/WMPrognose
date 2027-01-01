// Bausteine der Handy-Oberfläche: immer eine Aufgabe, eine große Handlung, eine klare Rückmeldung.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerPublic, RoundView, View } from '../../../shared/types';
import { store, type Ack } from '../net';
import { Icon } from '../ui/Icon';

export type Act = (a: any) => Promise<Ack>;
export interface PP { view: View; round: RoundView; act: Act; serverNow: () => number; /** genaue Serverzeit für den Buzzer */ sync?: () => { now: number; u: number }; room: string; pid: string }
export type MP = PP & { d: any };

const ERR: Record<string, string> = {
  closed: 'Die Zeit ist um.', already_submitted: 'Du hast schon abgegeben.', invalid: 'Das passt hier nicht. Prüf deine Eingabe.', paused: 'Gerade ist Pause.',
  not_enough_points: 'So viele Punkte hast du nicht.', wrong_step: 'Diese Karte ist schon vorbei.', slot_taken: 'Dieser Platz ist schon belegt.', no_attempts_left: 'Keine Versuche mehr.',
  session_replaced: 'Dieses Gerät wurde abgemeldet.', review_needed: 'Erst die offenen Antworten prüfen.', invalid_target: 'Das kannst du nicht wählen.', invalid_bet: 'Dieser Einsatz geht nicht.',
  not_defuser: 'Den Code gibt jemand anderes ein.', eliminated: 'Du bist in dieser Runde raus.', duelist: 'Im Duell tippst du nicht mit.', spectator: 'Du schaust diesmal zu.', is_word: 'Das ist das geheime Wort selbst. Nimm ein anderes.', not_impostor: 'Nur der Hochstapler rät das Wort.',
  stale: 'Die Show ist schon weiter.', own_lie: 'Das ist deine eigene Erfindung.', invalid_option: 'Diese Antwort gibt es nicht.', low_gt_high: 'Der erste Wert muss kleiner sein.', not_your_turn: 'Du bist gerade nicht dran.', network: 'Keine Verbindung.',
};
export const errText = (e?: string) => (e && ERR[e]) || 'Das hat nicht geklappt. Versuch es noch einmal.';

/** Entwurf, der Neuladen und App-Wechsel übersteht. */
export function useDraft<T>(key: string, initial: T): [T, (v: T) => void, () => void] {
  const full = 'outplay.draft.' + key, [v, setV] = useState<T>(() => store.get<T>(full) ?? initial), k = useRef(full); 
  useEffect(() => { if (k.current !== full) { k.current = full; setV(store.get<T>(full) ?? initial); } }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, x => { setV(x); store.set(k.current, x); }, () => store.del(k.current)];
}
export function useSender(act: Act) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const send = async (payload: any, a: any = { k: 'submit', payload }): Promise<Ack> => { setBusy(true); setMsg(''); const r = await act(a); setBusy(false); if (r.ok) buzzPhone(25); else setMsg(errText(r.err)); return r; };
  return { busy, msg, send };
}
export const buzzPhone = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* iPhone: keine Vibration im Browser */ } };

/**
 * Passt der Inhalt nicht auf den Bildschirm, wird er stufenweise kompakter (Abstände, dann Schrift, nie unter 15 px und nie unter 44 px Tippfläche).
 * Erst wenn auch die kompakteste Stufe nicht reicht, zum Beispiel bei stark vergrößerter Schrift, wird gescrollt.
 */
export function useFit(key: unknown) {
  const ref = useRef<HTMLDivElement>(null), sig = useRef('');
  const fit = useRef(() => { const el = ref.current, b = el?.querySelector<HTMLElement>('.ask-b'); if (!el || !b) return; const now = () => `${el.clientWidth}|${el.clientHeight}|${b.clientHeight}|${b.scrollHeight}`; if (sig.current === now()) return; for (let l = 0; l < 4; l++) { el.dataset.fit = String(l); if (b.scrollHeight <= b.clientHeight + 1) break; } sig.current = now(); }).current;
  useLayoutEffect(() => { sig.current = ''; fit(); }, [key, fit]); useLayoutEffect(() => { fit(); });
  useEffect(() => { const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return; const o = new ResizeObserver(() => fit()); o.observe(el); void document.fonts?.ready.then(() => { sig.current = ''; fit(); }); return () => o.disconnect(); }, [fit]);
  return ref;
}
/** Frage oben, Bedienung in der Mitte, Hauptknopf unten – der Knopf bleibt auch bei offener Tastatur erreichbar. */
export function Ask({ q, hint, children, foot, center }: { q?: ReactNode; hint?: ReactNode; children?: ReactNode; foot?: ReactNode; center?: boolean }) {
  const ref = useFit(typeof q === 'string' ? q : 0);
  return <div className="ask" ref={ref}><div className="ask-b">{q && <h2 className="ask-q">{q}</h2>}{hint && <p className="ask-h">{hint}</p>}<div className={`ask-m ${center ? 'mid' : ''}`}>{children}</div></div>{foot && <div className="ask-f">{foot}</div>}</div>;
}
export function Go({ s, off, onClick, children }: { s: { busy: boolean; msg: string }; off?: boolean; onClick: () => void; children: ReactNode }) {
  return <>{s.msg && <p className="p-err" role="alert">{s.msg}</p>}<button type="button" className="p-btn" disabled={off || s.busy} onClick={onClick}>{s.busy ? 'Wird gesendet …' : children}</button></>;
}
/** Abgegeben: Handy ist fertig, Blick zum Fernseher. */
export function Sent({ mine, label = 'Abgegeben', sub = 'Jetzt auf den Fernseher schauen.' }: { mine?: ReactNode; label?: string; sub?: string }) {
  return <div className="p-state ok"><span className="p-ring"><Icon n="check" /></span><h2>{label}</h2>{mine !== undefined && mine !== '' && <div className="p-mine">{mine}</div>}<p>{sub}</p></div>;
}
export function Wait({ t, s, icon = 'tv' }: { t: string; s?: string; icon?: string }) {
  return <div className="p-state"><span className="p-ring"><Icon n={icon} /></span><h2>{t}</h2>{s && <p>{s}</p>}</div>;
}
export const Late = ({ sent, done }: { sent?: boolean; done?: boolean }) => done ? <Wait t="Das war’s" s="Gleich kommt die Auflösung." /> : sent ? <Sent sub="Gleich kommt die Auflösung." /> : <Wait t="Zeit ist um" s="Gleich kommt die Auflösung." icon="time" />;
/** Eine Textantwort. */
export function TextAnswer({ p, id, q, hint, ph, btn, max = 80, mode, wrap }: { p: PP; id: string; q?: ReactNode; hint?: ReactNode; ph: string; btn: string; max?: number; mode?: 'text' | 'decimal'; wrap: (v: string) => any }) {
  const s = useSender(p.act), [v, setV, clear] = useDraft<string>(`${p.room}.${p.round.rid}.${id}`, '');
  const go = async () => { if (!v.trim() || s.busy) return; const r = await s.send(wrap(v)); if (r.ok) clear(); };
  return <Ask q={q} hint={hint} foot={<Go s={s} off={!v.trim()} onClick={go}>{btn}</Go>}><input className="p-in" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" inputMode={mode} maxLength={max} placeholder={ph} aria-label={ph} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void go(); }} /></Ask>;
}
export function Choice({ opts, sel, off, onPick }: { opts: { id: string; t: ReactNode; off?: boolean }[]; sel: string | null; off?: boolean; onPick: (id: string) => void }) {
  return <div className="p-choice">{opts.map((o, i) => <button type="button" key={o.id} disabled={off || o.off} aria-pressed={sel === o.id} onClick={() => onPick(o.id)}><b>{String.fromCharCode(65 + i)}</b><span>{o.t}</span></button>)}</div>;
}
export const nameOfPid = (ps: PlayerPublic[], id?: string | null) => ps.find(p => p.id === id)?.name ?? '';
