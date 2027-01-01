// Spielflächen: je Spiel eine eigene Bühne. Antworten, Treffer und Punkte stehen immer an den Pulten – hier steht nur, was das Spiel ausmacht.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerPublic, RoundView, View } from '../../../shared/types';
import { Avatar, accent, HostFace } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { MapView } from '../ui/MapView';
import { SceneView } from '../ui/SceneView';
import { useTick } from '../ui/widgets';
import { Fit, useCanvas } from './Canvas';
import { fmt, notYet, slotLabel } from './marks';
import { One } from './Pods';

export interface SP { view: View; round: RoundView; serverNow: () => number; /** ohne Inszenierung: alles sofort zeigen */ still?: boolean }
const pl = (v: View, id: string | null | undefined): PlayerPublic | undefined => v.players.find(p => p.id === id);
const LET = (i: number) => String.fromCharCode(65 + i);
/** Die Vorschau in der Verwaltung hat keinen Raum auf dem Server: Bilder und Töne kommen dort direkt aus der Frage. */
export const previewTask: { task: any } = { task: null };
const fromTask = (t: any, n: string): string => (n === 'solution' ? t.image : t.mode === 'match' ? (n[0] === 'L' ? t.pairs?.[+n[1]]?.leftImg : t.pairs?.[t.order?.[+n[1]]]?.rightImg) : t.mode === 'lineup' ? t.items?.[+n.slice(1)]?.image : t.mode === 'pixel' ? t.levels?.[+n.slice(1)] : t.mode === 'sound' ? (n === 'a2' && t.audio2) || t.audio : t.mode === 'hilo' ? t.items?.[+n.slice(1)]?.image : t.image) || '';
const media = (v: View, token: string, name: string) => previewTask.task && location.pathname.startsWith('/admin') ? fromTask(previewTask.task, name) : `/api/media/${v.room.code}/${token}/${name}`;
const expl = (t?: string) => (t && !/^So funktioniert/.test(t) ? t : '');
const who = (v: View, ids: string[]) => ids.map(i => pl(v, i)?.name).filter(Boolean).join(', ');

/** Frage groß; darunter optional Inhalt. */
const Q = ({ t, small, children }: { t: string; small?: boolean; children?: ReactNode }) => <Fit max={small ? 1 : 1.5} base={small ? 34 : 44}><h2 className="q">{t}</h2>{children}</Fit>;
/** Lösung: kleine Zeile, großes Wort, ein Satz dazu. */
const Solve = ({ pre, sol, fact }: { pre: string; sol: ReactNode; fact?: string }) => <Fit base={44} max={1.35} className="solve"><small>{pre}</small><h2 className="sol show">{sol}</h2>{expl(fact) && <p>{expl(fact)}</p>}</Fit>;

/** Lösung über einer Zahlen- oder Zeitachse: wenig Höhe, deshalb Lösung links, Erklärung rechts. */
const SolveWide = ({ pre, sol, fact }: { pre: string; sol: ReactNode; fact?: string }) => expl(fact) ? <div className="two solw"><Fit base={40} max={1.2} className="solve"><small>{pre}</small><h2 className="sol show">{sol}</h2></Fit><Fit base={36} max={1} className="left"><p>{expl(fact)}</p></Fit></div> : <Solve pre={pre} sol={sol} />;

function Bar({ round, serverNow, until }: SP & { until?: number | null }) {
  useTick(200); const total = until !== undefined ? round.buzzer?.opts?.answerSeconds : round.stageSeconds; const end = until !== undefined ? until : round.deadline;
  const left = round.pausedLeft ?? (end ? end - serverNow() : null); if (left === null || !total) return <div className="tbar" />;
  return <div className="tbar"><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, left / total / 1000)).toFixed(3)})` }} /></div>;
}
/** Rechte Spalte der Hinweisspiele: erreichbare Punkte – oder wer gerade antwortet. */
function Worth(p: SP & { pts: number }) {
  const b = p.round.buzzer, a = b?.active ? pl(p.view, b.active) : undefined, running = p.round.stage === 'open';
  if (b?.on && a) return (
    <Fit className="turn" base={44} max={1.2}><div style={{ ['--c' as any]: accent(a.avatar) }}><div className="who show">{a.name}</div><small>antwortet für {b.worth} Punkte</small><Bar {...p} until={b.answerUntil} />
      {b.close && <div className="close"><p>{b.close.lot ? 'Gleichzeitig! Das Los entscheidet.' : 'Knapp!'}</p>{b.close.order.slice(0, 3).map((o, i) => <div key={o.pid}><span>{pl(p.view, o.pid)?.name}</span><span>{b.close!.lot ? (i ? '' : 'gezogen') : i ? `+${(o.d / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s` : 'zuerst'}</span></div>)}</div>}</div></Fit>);
  return <Fit className="worth" base={44} max={1.2}>{running ? <><div className="n show">{b?.on ? b.worth || p.pts : p.pts}</div><small>Punkte</small><Bar {...p} /></> : <small className="wait">Gleich kommt die Lösung</small>}</Fit>;
}
const Two = ({ children, cols = '1fr minmax(300px, 24%)' }: { children: ReactNode; cols?: string }) => <div className="two" style={{ gridTemplateColumns: cols }}>{children}</div>;
const Options = ({ opts, state }: { opts: string[]; state?: (i: number) => string }) => <div className={`opts n${opts.length}`}>{opts.map((o, i) => <div key={i} className={`opt2 ${state?.(i) ?? ''}`}><b className="show">{LET(i)}</b><Fit base={42} max={1} align="center"><span>{o}</span></Fit></div>)}</div>;

function Geo({ view, round, still }: SP) {
  const d = round.data, rev = round.reveal, { k, W } = useCanvas(), show = round.stage === 'locked' || !!rev;
  const src: any[] = rev ? rev.guesses : d.pins ?? [], wait = new Set(still ? [] : notYet(round)), all = !!rev && !wait.size;
  const pins = src.filter(g => pl(view, g.pid)).map((g, i) => { const p = pl(view, g.pid)!; return { id: g.pid, ll: { lat: g.lat, lon: g.lon }, avatar: p.avatar, label: rev ? `${fmt(g.km)} km` : undefined, delay: rev ? 0 : i * 0.25, hide: wait.has(g.pid), best: all && g.place === 1, color: accent(p.avatar) }; });
  return <Two cols={W > 1700 ? '27% 1fr' : '26% 1fr'}>{rev ? <Solve pre={d.prompt} sol={rev.answer.label ?? 'Hier war’s'} fact={rev.explain} /> : <Q t={d.prompt} />}
    <div className="mapbox"><MapView kind={d.map} mode="show" uiScale={1.7} renderScale={k} pins={show ? pins : []} answer={rev ? { lat: rev.answer.lat, lon: rev.answer.lon } : undefined} fit={show} className="fill" /></div></Two>;
}
function Rank({ view, round }: SP) {
  const d = round.data, rev = round.reveal; void view;
  const cards: { t: string; v?: string }[] | null = rev ? rev.items.map((x: any) => ({ t: x.text, v: x.value })) : d.variant === 'sort' && d.pool ? d.pool.map((x: any) => ({ t: x.text })) : null;
  return <div className="col"><div className={rev ? 'f2' : 'f3'}><Q t={d.prompt} small={!!rev} /></div>
    {cards ? <div className={`${rev ? 'f8' : 'f6'} rk`}><div className="rkends"><span>{d.topLabel ?? rev?.topLabel}</span><i /><span>{d.bottomLabel ?? rev?.bottomLabel}</span></div><div className="rkcards">{cards.map((c, i) => <div key={i} className={`kc ${rev ? 'fin' : ''}`} style={{ animationDelay: `${i * 0.18}s` }}><b className="show">{rev ? i + 1 : ''}</b><Fit base={46} max={1}><span className="show">{c.t}</span></Fit>{c.v && <em className="show"><Fit base={40} max={1}>{c.v}</Fit></em>}</div>)}</div></div>
      : <div className="f6"><Fit base={50}><small>{round.stage === 'open' ? `Karte ${(d.step ?? 0) + 1} von ${d.steps}` : 'Alle Karten liegen'}</small><h2 className="sol show" key={d.step}>{round.stage === 'open' ? d.item : ''}</h2><p className="mut">{(d.seen ?? []).join(' · ')}</p></Fit></div>}
    {rev && expl(rev.explain) && <div className="f2"><Fit base={34} max={1}><p className="fact">{expl(rev.explain)}</p></Fit></div>}</div>;
}
/** Zahlenachse mit Figuren (Schätzspiele). */
function Axis({ view, marks, answer, unit }: { view: View; marks: { pid: string; lo: number; hi: number; best?: boolean }[]; answer: number; unit: string }) {
  const vals = [answer, ...marks.flatMap(m => [m.lo, m.hi])], mn = Math.min(...vals), mx = Math.max(...vals), log = mn > 0 && mx / mn > 20, f = (v: number) => (log ? Math.log(v) : v), a = f(mn), b = f(mx);
  const pos = (v: number) => (b === a ? 50 : 5 + ((f(v) - a) / (b - a)) * 90), rows = marks.filter(m => pl(view, m.pid)), n = Math.max(1, rows.length);
  return <div className="axis2"><i className="al" /><div className="ans2" style={{ left: `${pos(answer)}%` }}><b className="show">{fmt(answer, unit)}</b></div>
    {rows.map((m, i) => { const p = pl(view, m.pid)!, l = pos(m.lo), r = pos(m.hi); return <div key={m.pid} className={`am ${m.best ? 'best' : ''}`} style={{ left: `${l}%`, width: `${r - l}%`, top: `calc(92px + (100% - 92px) * ${((i * 0.62) / n).toFixed(3)})`, ['--c' as any]: accent(p.avatar), animationDelay: `${0.2 + i * 0.2}s` }}>{m.hi !== m.lo ? <i /> : null}<span><Avatar a={p.avatar} size="100%" /></span></div>; })}</div>;
}
/** Schätzpunkte, Wette und Summe getrennt – damit jeder sieht, woher seine Punkte kommen. */
/** Setz auf mich, Auflösung Schritt für Schritt: Lösung, Schätzungen mit Abweichung, beste Schätzung, Schätzpunkte, Wetten einzeln, neue Stände. */
function EstTable({ view, round, still }: { view: View; round: RoundView; still?: boolean }) {
  const rev = round.reveal, n = still || !round.show ? 99 : round.show.n, pf = (x: number) => x.toLocaleString('de-DE'), sg = (x: number) => (x > 0 ? `+${pf(x)}` : x < 0 ? `−${pf(-x)}` : '0'), nm = (id: string) => pl(view, id)?.name ?? '', fs = view.players.length > 6 ? 32 : view.players.length > 4 ? 38 : 46;
  const order = [...rev.guesses.map((g: any) => g.pid), ...view.players.map(p => p.id).filter(id => !rev.guesses.some((g: any) => g.pid === id))], win: string[] = rev.winners;
  const rows = order.flatMap(id => { const p = pl(view, id), i = rev.bets.findIndex((x: any) => x.pid === id); return p ? [{ p, g: rev.guesses.find((x: any) => x.pid === id), b: i < 0 ? null : rev.bets[i], open: n >= 4 + i, sum: round.results?.[id] ?? 0 }] : []; }), end = n >= 4 + rev.bets.length, cur = n >= 4 && !end ? rev.bets[n - 4] : null, off = (v: number) => { const d = Math.abs(v - rev.answer); return d ? `${d >= 1e6 ? `${fmt(Math.round(d / 1e5) / 10)} Mio.` : fmt(d >= 1000 ? Math.round(d) : Math.round(d * 100) / 100, rev.unit)} daneben` : 'genau richtig'; };
  const say = end ? (rev.bets.length ? 'Die neuen Stände' : 'Niemand hat gewettet') : cur ? <>{nm(cur.pid)} setzt {pf(cur.amount)} auf {cur.target === cur.pid ? 'sich selbst' : nm(cur.target)}: <b className={cur.won ? 'pos' : 'neg'}>{cur.won ? 'gewonnen' : 'verloren'}</b></> : n === 3 ? `${pf(rev.points ?? 0)} Punkte für die beste Schätzung` : n === 2 ? (win.length ? `Am nächsten dran: ${win.map(nm).join(' und ')}` : 'Niemand hat geschätzt') : n === 1 ? 'So habt ihr geschätzt' : 'Die Lösung';
  return <div className="two" style={{ gridTemplateColumns: '28% 1fr' }}><Fit base={40} max={1.2} className="solve"><small>{round.data.prompt}</small><h2 className="sol show">{fmt(rev.answer, rev.unit)} <small>{rev.unit}</small></h2><p className="esay">{say}</p></Fit>
    <div className="estw"><div className="est" style={{ fontSize: `min(${fs}px, 3.3cqw)` }}><div className="eh"><span /><span>{n >= 1 && 'Schätzung'}</span><span>{n >= 3 && 'Punkte'}</span><span>{n >= 4 && 'Wette'}</span><span>{end && 'Neuer Stand'}</span></div>
      {rows.map(({ p, g, b, open, sum }) => { const was = (rev.before?.[p.id] ?? 0) as number; return <div key={p.id} className={`${g?.best && n >= 2 ? 'best' : ''} ${cur?.pid === p.id ? 'cur' : ''}`} style={{ ['--c' as any]: accent(p.avatar) }}><span className="en"><i><Avatar a={p.avatar} size="100%" /></i><One className="show" size={fs} min={12}>{p.name}</One></span>
        <span className="ew">{n >= 1 && <><b className="show" style={g && fmt(g.value, rev.unit).length > 9 ? { fontSize: '.92em' } : undefined}>{g ? fmt(g.value, rev.unit) : '–'}</b><small>{g ? off(g.value) : 'keine Schätzung'}</small></>}</span><b className={`show ${n >= 3 && g?.points ? 'pos' : 'none'}`}>{n >= 3 ? sg(g?.points ?? 0) : ''}</b>
        <span className="ew">{b ? open && <><b className={`show ${b.won ? 'pos' : 'neg'}`}>{sg(b.delta)}</b><small>{pf(b.amount)} auf {b.target === p.id ? 'sich' : nm(b.target)}</small></> : n >= 4 && <><b className="show none">–</b><small>kein Einsatz</small></>}</span>
        <span className="ew">{end && <><b className="show">{pf(was + sum)}</b><small>{pf(was)} <em className={sum > 0 ? 'pos' : sum < 0 ? 'neg' : ''}>{sg(sum)}</em></small></>}</span></div>; })}</div></div></div>;
}
/** Alle Schätzungen mit Namen, von klein nach groß. */
function GuessList({ view, d }: { view: View; d: any }) {
  const g: any[] = (d.guesses ?? []).slice().sort((a: any, b: any) => a.value - b.value), two = g.length > 5, fs = g.length > 4 ? 44 : 54;
  return <div className={`gls ${two ? 'two2' : ''}`} style={{ fontSize: fs }}>{g.map(x => { const p = pl(view, x.pid); return p && <div key={x.pid} style={{ ['--c' as any]: accent(p.avatar) }}><i><Avatar a={p.avatar} size="100%" /></i><One className="show" size={two ? 34 : fs}>{p.name}</One><b className="show">{fmt(x.value, d.unit)}</b></div>; })}</div>;
}
function Estimate({ view, round, still }: SP) {
  const d = round.data, rev = round.reveal;
  if (rev?.allIn) return <EstTable view={view} round={round} still={still} />;
  if (d.allIn && round.stage !== 'open') return <div className="two" style={{ gridTemplateColumns: '42% 1fr' }}><Fit base={42} max={1.25} className="left"><h2 className="q">{d.prompt}</h2><p className="gold">{round.stage === 'look' ? 'Das sind eure Schätzungen.' : round.stage === 'bet' ? 'Welche Schätzung liegt am nächsten?' : 'Alle sind fertig.'}</p><p className="mut">{round.stage === 'look' ? (d.canBet ? 'Schaut sie euch in Ruhe an. Gleich dürft ihr wetten.' : 'Niemand hat Punkte zum Wetten. Gleich kommt die Lösung.') : round.stage === 'bet' ? 'Setz am Handy Punkte darauf, oder spiel ohne Einsatz weiter.' : 'Gleich kommt die Lösung.'}</p></Fit><GuessList view={view} d={d} /></div>;
  if (rev) return <div className="col"><div className="f5"><SolveWide pre={d.prompt} sol={<>{fmt(rev.answer, rev.unit)} <small>{rev.unit}</small></>} fact={rev.explain} /></div><div className="f4"><Axis view={view} answer={rev.answer} unit={rev.unit} marks={rev.guesses.map((g: any) => ({ pid: g.pid, lo: g.value, hi: g.value, best: g.best }))} /></div></div>;
  return <Q t={d.prompt}>{round.stage === 'open' ? <p className="mut">Antwort in {d.unit}</p> : <p className="gold">{round.stage === 'bet' ? 'Wem vertraust du? Setz deine Punkte am Handy.' : 'Die Einsätze stehen.'}</p>}</Q>;
}
function Corridor({ view, round }: SP) {
  const d = round.data, rev = round.reveal;
  if (rev) return <div className="col"><div className="f4"><SolveWide pre={d.prompt} sol={<>{fmt(rev.answer, rev.unit)} <small>{rev.unit}</small></>} fact={rev.explain} /></div><div className="f5"><Axis view={view} answer={rev.answer} unit={rev.unit} marks={rev.rows.filter((r: any) => r.low !== null).map((r: any) => ({ pid: r.pid, lo: r.low, hi: r.high, best: r.hit }))} /></div></div>;
  return <Q t={d.prompt}><p className="mut">Dein Bereich in {d.unit}: von … bis …</p></Q>;
}
function Glitch({ view, round }: SP) {
  const d = round.data, rev = round.reveal;
  const taps = (rev ? rev.rows.filter((r: any) => r.tap).map((r: any) => ({ ...r.tap, avatar: pl(view, r.pid)?.avatar, hit: r.hit })) : (d.taps ?? []).map((t: any) => ({ ...t, avatar: pl(view, t.pid)?.avatar })));
  if (!d.sceneData) return <Fit><h2 className="q">Was hat sich verändert?</h2><p className="mut">Das neue Bild ist jetzt auf deinem Handy.</p></Fit>;
  return <Two cols="1fr 26%"><div className="scenebox"><SceneView scene={d.sceneData} zones={rev?.zones} taps={taps} className="fill" /></div>{rev ? <Fit><h2 className="sol show">Hier war’s</h2>{expl(rev.explain) && <p>{expl(rev.explain)}</p>}</Fit> : <Fit><h2 className="q">{round.stage === 'view' ? 'Genau merken!' : d.prompt}</h2></Fit>}</Two>;
}
function Code({ round }: SP) {
  const d = round.data, rev = round.reveal;
  return <Fit><h2 className="q">{d.prompt}</h2>{d.display && <pre className="disp">{d.display}</pre>}{rev && <><h2 className="sol show">{rev.answer}</h2><p>{expl(rev.explain)}</p></>}</Fit>;
}
function Unique({ view, round }: SP) {
  const d = round.data, rev = round.reveal, groups: any[] = rev?.groups ?? d.groups ?? [];
  if (rev) { const u = groups.filter(g => rev.results[g.members[0]]?.points > 0); return <Solve pre={d.prompt} sol={u.length ? (u.length === 1 ? 'Eine Antwort war einzigartig' : `${u.length} Antworten waren einzigartig`) : 'Keine Antwort war einzigartig'} fact={rev.explain} />; }
  void view; return <Q t={d.prompt}>{round.stage !== 'open' && <p className="gold">{round.stage === 'review' ? 'Die Antworten werden geprüft …' : 'Alle Antworten sind da.'}</p>}</Q>;
}
function Match({ view, round }: SP) {
  const d = round.data, rev = round.reveal, tok = d.media ?? rev?.media, cell = (t: string, img: string | null) => img ? <div className={`mi ${t ? '' : 'solo'}`}><img src={media(view, tok, img)} alt="" />{t && <Fit base={42} max={1}>{t}</Fit>}</div> : <Fit base={42} max={1}>{t}</Fit>;
  return <div className="col"><div className="f2"><Q t={d.prompt} small /></div><div className={`f8 mm ${rev ? 'rev' : ''}`}>{Array.from({ length: d.left?.length ?? rev.pairs.length }, (_, i) => <div key={i} className="mr" style={{ animationDelay: `${i * 0.2}s` }}><div>{rev ? cell(rev.pairs[i].left, rev.pairs[i].li ? 'L' + i : null) : cell(d.left[i], d.leftImg?.[i] ? 'L' + i : null)}</div><i /><div>{rev ? cell(rev.pairs[i].right, rev.pairs[i].ri ? 'R' + rev.order.indexOf(i) : null) : cell(d.right[i], d.rightImg?.[i] ? 'R' + i : null)}</div></div>)}</div></div>;
}
const Clues = ({ clues, n, now, pre }: { clues: string[]; n: number; now: number; pre: string }) => <Fit className="left" base={46} max={1.2}><p className="mut lp">{pre}</p><div className={`tclues ${now < 0 ? 'full' : ''}`}>{Array.from({ length: 4 }, (_, i) => i < n ? <div key={i + (i === now ? 'n' : '')} className={`tclue ${i === now ? 'now' : ''}`}><b className="show">{i + 1}</b><p>{clues[i]}</p></div> : <div key={i} className="tclue wait"><b /><i /></div>)}</div></Fit>;
function Link(p: SP) {
  const { round } = p, d = round.data, rev = round.reveal; if (rev) { const sol = <Solve pre="Gesucht war" sol={rev.answer} fact={rev.explain} />, n = p.still ? 4 : round.show?.n ?? 4;
    return <Two><Clues clues={rev.clues} n={n} now={n < 4 ? n - 1 : -1} pre={d.prompt} />{rev.media ? <div className="col"><div className="f6"><div className="pix"><img className="clear" src={media(p.view, rev.media, 'solution')} alt="" /></div></div><div className="f4">{sol}</div></div> : sol}</Two>; }
  const clues: string[] = d.clues ?? [];
  return <Two><Clues clues={clues} n={clues.length} now={clues.length - 1} pre={d.prompt} /><Worth {...p} pts={d.points[d.level]} /></Two>;
}
function Twist(p: SP) {
  const { round } = p, d = round.data, rev = round.reveal; useTick(500); if (rev) return <Solve pre={`Aus „${rev.twisted}“ wird`} sol={rev.answer} fact={rev.explain} />;
  const left = round.pausedLeft ?? (round.deadline ? round.deadline - p.serverNow() : 0), q = Math.max(0, Math.min(1, left / 1000 / (round.stageSeconds || 1)));       // wie in der Wertung: halbe Punkte sicher, Rest nach Zeit
  const live: RoundView = round.buzzer?.on && !round.buzzer.active ? { ...round, buzzer: { ...round.buzzer, worth: 0 } } : round;
  return <Two><Fit base={56} max={1.5}><small className="mut">{d.prompt}</small><h2 className="flip show">{d.twisted}</h2></Fit><Worth {...p} round={live} pts={Math.round(round.points * (0.5 + 0.5 * q))} /></Two>;
}
function Pixel(p: SP) {
  const { round, view } = p, d = round.data, rev = round.reveal, token = rev ? rev.media : d.media, lv = rev ? (p.still ? 5 : round.show?.n ?? 5) - 1 : d.level;
  return <Two cols={rev ? '1fr 30%' : '1fr 22%'}><div className="pix"><img key={lv} className={rev && lv === 4 ? 'clear' : ''} src={media(view, token, `l${lv}`)} alt="" /></div>
    {rev ? <Solve pre="Das war" sol={rev.answer} fact={rev.explain} /> : <div className="col"><div className="f3"><Q t={d.prompt} small /></div><div className="f6"><Worth {...p} pts={d.points[d.level]} /></div></div>}</Two>;
}
function Sound(p: SP) {
  const { round, view } = p, d = round.data, rev = round.reveal, token = rev ? rev.media : d.media, last = useRef('');
  const wait = !rev && (round.buzzer?.active || round.pausedLeft !== null);
  useEffect(() => {
    if (!token || wait) return; const key = rev ? 'reveal' : `${d.plays}`; if (last.current === key) return; last.current = key;
    const au = new Audio(media(view, token, rev ? 'a1' : d.plays >= 2 ? 'a2' : 'a1')); au.play().catch(() => { /* erst nach „Bildschirm starten“ erlaubt */ }); return () => { au.pause(); };
  }, [token, d.plays, !!rev, !!wait]); // eslint-disable-line react-hooks/exhaustive-deps
  const wave = <div className={`wv ${rev || wait ? 'still' : ''}`}>{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 7) * 0.09}s`, height: `${22 + ((i * 37) % 74)}%` }} />)}</div>;
  if (rev) return <div className="col"><div className="f3">{wave}</div><div className="f6"><Solve pre="Das war" sol={rev.answer} fact={rev.explain} /></div></div>;
  return <Two><div className="col"><div className="f5">{wave}</div><div className="f4"><Fit base={46}><h2 className="q">{d.hint ? d.hint : d.prompt}</h2>{!d.hint && <p className="mut">{['Erstes Hören', 'Zweites Hören', 'Mit Hinweis'][d.phase]}</p>}</Fit></div></div><Worth {...p} pts={d.points[d.phase]} /></Two>;
}
function Vote({ view, round }: SP) {
  const d = round.data, rev = round.reveal; if (!rev) return <Q t={d.prompt} />;
  const list = rev.counts.filter((c: any) => c.votes > 0), max = Math.max(1, rev.max);
  return <Two cols="38% 1fr"><Fit><h2 className="q">{rev.prompt}</h2><p className="gold">{rev.tie ? 'Gleichstand an der Spitze, keine Punkte.' : rev.noConsensus ? 'Kein Konsens, keine Punkte.' : rev.winners.length > 1 ? 'Gleichstand an der Spitze, beide zählen.' : 'Konsens gefunden!'}</p></Fit>
    <div className="vb">{list.map((c: any, i: number) => { const p = pl(view, c.pid); return <div key={c.pid} className={rev.winners.includes(c.pid) ? 'win' : ''} style={{ ['--c' as any]: p ? accent(p.avatar) : '#d9d6e3', animationDelay: `${(list.length - 1 - i) * 0.5}s` }}><span className="fa">{p ? <Avatar a={p.avatar} size="100%" /> : <HostFace photo={rev.photo} />}</span><One className="show vn" size={48}>{(c.host ? c.name : p?.name) ?? ''}</One><div><i style={{ width: `${(c.votes / max) * 100}%` }} /></div><em className="show">{c.votes}</em></div>; })}</div></Two>;
}
/** Reihenfolge der Auflösung: erst die Wahrheit, dann jede Lüge, auf die jemand hereingefallen ist (die erfolgreichste zuletzt). */
const lies = (rev: any): any[] => rev.options.filter((o: any) => !o.truth && o.pickers.length).sort((a: any, b: any) => a.pickers.length - b.pickers.length);
export const bluffSecs = (rev: any) => 1 + 1.8 + lies(rev).length * 1.9;
function Bluff({ view, round, still }: SP) {
  const d = round.data, rev = round.reveal, opts: any[] | null = rev?.options ?? d.options ?? null, seq: string[] = rev ? lies(rev).map(o => o.id) : [], end = seq.length + 2, [n, setN] = useState(still ? 99 : 0);
  useEffect(() => { if (!rev || still) return; const t = Array.from({ length: end }, (_, i) => setTimeout(() => setN(i + 1), 1000 + (i ? 1800 + (i - 1) * 1900 : 0))); return () => t.forEach(clearTimeout); }, [!!rev]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!opts || round.stage === 'open') return <Q t={d.prompt}><p className="gold">Erfinde eine Antwort, die echt klingt.</p></Q>;
  if (!rev) return <div className="col"><div className="f3"><Q t={d.prompt} small /></div><div className={`f8 opts n${opts.length}`}>{opts.map((o, i) => <div key={o.id} className="opt2"><b className="show">{LET(i)}</b><Fit base={46} max={1}><span>{o.text}</span></Fit></div>)}</div></div>;
  const faces = (ids: string[]) => ids.map((id, i) => { const p = pl(view, id); return p && <span key={id} style={{ animationDelay: `${0.25 + i * 0.15}s` }}><Avatar a={p.avatar} size="100%" /></span>; });
  return <div className="col"><div className="f2"><Q t={d.prompt} small /></div><div className={`f8 bl2 ${opts.length > 5 ? 'c2' : ''}`}>{opts.map((o, i) => {
    const at = o.truth ? 1 : seq.indexOf(o.id) + 2, dud = !o.truth && !o.pickers.length, on = dud ? n >= end : n >= at, cls = !on ? '' : o.truth ? 'good' : dud ? 'gone' : 'lie';
    return <div key={o.id} className={`bo ${cls}`}><b className="show">{LET(i)}</b><Fit base={44} max={1} className="left"><span>{o.text}</span>{on && (o.truth ? <small>Die richtige Antwort</small> : o.authors.length > 0 && <small>gelogen von {who(view, o.authors)}</small>)}</Fit>
      {on && o.pickers.length > 0 && <div className="bf">{faces(o.pickers)}<em style={{ animationDelay: `${0.35 + o.pickers.length * 0.15}s` }}>+{o.truth ? rev.points : o.pickers.length * rev.bluffPoints}</em></div>}</div>; })}</div></div>;
}
function Duel({ view, round }: SP) {
  const d = round.data, rev = round.reveal, [a, b] = d.duelists.map((x: string) => pl(view, x)) as (PlayerPublic | undefined)[];
  if (!rev && round.stage === 'bet' && d.question) return <div className="col"><div className="f4"><Q t={d.question.q}><p className="mut">Frage {d.q + 1} von 3</p></Q></div><div className="f5"><Options opts={d.question.options} /></div></div>;
  const side = (p?: PlayerPublic) => p && <div className={`dl ${rev ? (rev.winner === p.id ? 'win' : rev.winner ? 'lose' : '') : ''}`} style={{ ['--c' as any]: accent(p.avatar) }}><div className="dav"><Avatar a={p.avatar} bust size="100%" mood={rev ? (rev.winner === p.id ? 'jubel' : rev.winner ? 'mist' : 'staun') : 'wach'} /></div><b className="show">{p.name}</b></div>;
  return <div className="duo2">{side(a)}<div className="vs2">{rev ? <Fit base={48}><h2 className="sol show">{rev.winner ? `${pl(view, rev.winner)?.name ?? ''} gewinnt` : 'Unentschieden'}</h2><h2 className="show big2">{rev.scores[a?.id ?? ''] ?? 0} : {rev.scores[b?.id ?? ''] ?? 0}</h2></Fit> : <Fit base={48}><h2 className="show big2">gegen</h2><p className="mut">{round.stage === 'open' ? 'Tippt am Handy: Wer gewinnt?' : d.prompt}</p></Fit>}</div>{side(b)}</div>;
}
function Arena({ view, round }: SP) {
  const d = round.data, rev = round.reveal, res = d.results?.[d.q];
  if (rev) { const s = rev.rows.filter((r: any) => r.survived === 3).map((r: any) => r.pid); return <Solve pre="Die Arena überstanden" sol={who(view, s) || 'Niemand'} fact={rev.explain} />; }
  if (!d.question) return <Q t={d.prompt} />;
  return <div className="col"><div className="f4"><Q t={d.question.q}>{round.stage === 'bet' && res ? <p className="gold">{res.eliminated.length ? `Raus: ${who(view, res.eliminated)}` : 'Alle sind noch dabei!'}</p> : <p className="mut">Frage {Math.min(d.q + 1, d.qCount)} von {d.qCount}</p>}</Q></div><div className="f5"><Options opts={d.question.options} state={i => (round.stage === 'bet' && res ? (res.correct === i ? 'good' : 'gone') : '')} /></div></div>;
}
function Timeline({ round }: SP) {
  const d = round.data, rev = round.reveal, A: { year: number; label: string }[] = (rev ?? d).anchors;
  return <div className="col"><div className="f4">{rev ? <SolveWide pre={d.prompt} sol={rev.answerYear} fact={rev.explain} /> : <Q t={d.prompt} />}</div>
    <div className="f5 tl"><i className="al" />{A.map((x, i) => <div key={i} className="ta" style={{ left: `${20 + i * 20}%` }}><b className="show">{x.year}</b><div><Fit base={44} max={1} align="start"><span>{x.label}</span></Fit></div></div>)}{[0, 1, 2, 3, 4].map(i => <div key={'g' + i} className={`tg ${rev ? (rev.correct === i ? 'good' : 'gone') : ''}`} style={{ left: `${10 + i * 20}%` }} title={slotLabel(A, i)}><b className="show">{rev && rev.correct === i ? <Icon n="check" /> : LET(i)}</b></div>)}</div></div>;
}
function Panic({ view, round }: SP) {
  const d = round.data, rev = round.reveal;
  const slots = <div className={`safe ${rev ? (rev.solved ? 'good' : 'bad') : ''}`}>{[0, 1, 2].map(i => <b key={i} className="show">{rev ? rev.code[i] : '?'}</b>)}</div>;
  if (rev) return <Two cols="1fr 46%"><Fit><h2 className="sol show">{rev.solved ? (rev.fast ? 'Blitzschnell entschärft!' : 'Entschärft!') : 'Zu spät!'}</h2>{slots}</Fit><Fit base={32} max={1} className="left"><ul className="pc">{rev.clues.map((c: any, i: number) => <li key={i}>{c.text}</li>)}</ul></Fit></Two>;
  return <Fit base={46}><h2 className="q">{d.prompt}</h2>{slots}<p><b>{pl(view, d.defuser)?.name}</b> gibt den Code ein. Sprecht euch ab!</p><div className="tries">{Array.from({ length: d.maxAttempts }, (_, i) => <i key={i} className={i < d.attempts ? 'x' : ''} />)}</div></Fit>;
}
function Impostor({ view, round }: SP) {
  const d = round.data, rev = round.reveal;
  if (rev) return <Solve pre="Das geheime Wort war" sol={rev.word} fact={`${pl(view, rev.impostor)?.name ?? ''} war der Hochstapler – ${rev.caught ? 'enttarnt!' : 'und keiner hat es gemerkt!'}${rev.guess ? ` Tipp auf das Wort: „${rev.guess}“, ${rev.guessed ? 'richtig' : 'falsch'}.` : ''}`} />;
  return <Fit><small className="mut">Thema</small><h2 className="sol show plain">{d.topic}</h2><p className="gold">{round.stage === 'open' ? 'Gib einen Hinweis, aber verrate nicht zu viel.' : round.stage === 'bet' ? 'Wer kennt das Wort nicht? Stimmt am Handy ab.' : 'Alle Stimmen sind da.'}</p></Fit>;
}
function Hilo({ view, round, serverNow }: SP) {
  const d = round.data, rev = round.reveal, { W } = useCanvas(); void serverNow;
  const img = (i: number) => media(view, d.media ?? rev?.media, 'i' + i), val = (v: number | null) => (v === null ? '?' : fmt(v, d.unit));
  if (rev || d.variant === 'place') {
    const line: any[] = rev ? rev.items.slice().sort((a: any, b: any) => a.value - b.value) : d.line, turn = pl(view, d.turn), card = d.card;
    const n = line.length, per = Math.max(1, Math.min(n, Math.floor((W - 112) / 176))), rows = Math.ceil(n / per), size = Math.ceil(n / rows);
    return <div className="col"><div className={rev ? 'f3' : 'f4'}>{rev ? <Fit base={40} max={1.2}><h2 className={expl(rev.explain) ? 'q qs' : 'q'}>{d.prompt}</h2>{expl(rev.explain) && <p className="mut">{expl(rev.explain)}</p>}</Fit> : <div className="hlnew">{card ? <><div className="hc new"><HCard c={card} img={img} v="?" /></div><Fit className="left"><p className="mut">{d.prompt}</p><h2 className="show who2" style={{ ['--c' as any]: turn ? accent(turn.avatar) : '#fff' }}>{turn?.name}</h2><p>Wo gehört die Karte hin?</p></Fit></> : <Fit><h2 className={`sol show ${d.res?.ok === false ? 'bad' : ''}`}>{d.res ? (d.res.ok ? 'Passt!' : d.res.slot === null ? 'Zeit vorbei!' : 'Daneben!') : 'Alle Karten liegen'}</h2></Fit>}</div>}</div>
      <div className={`${rev ? 'f8' : 'f5'} hl`}><div className="hlends"><span>{d.lowLabel}</span><i /><span>{d.highLabel}</span></div><div className="hlrows">{Array.from({ length: rows }, (_, r) => <div key={r} className="hlrow">{line.slice(r * size, (r + 1) * size).map((c, j) => { const i = r * size + j; return <div key={c.i} className="hw">{!rev && card && <b className="hg show">{i + 1}</b>}<div className={`hc ${c.img ? 'img' : ''} ${d.newIdx === c.i && !rev ? (d.res?.ok ? 'good' : 'bad') : ''}`}><HCard c={c} img={img} v={val(c.value)} /></div>{!rev && card && i === n - 1 && <b className="hg show">{n + 1}</b>}</div>; })}</div>)}</div></div></div>;
  }
  if (!d.right) return <Q t={d.prompt} />;
  const open = round.stage === 'open', side = (c: any, q: boolean) => <div key={q ? 'q' + c.i : c.i} className={`cmp ${q ? (open ? 'asked' : 'done') : ''}`}>{c.img && <img src={img(c.i)} alt="" />}<Fit base={52} max={1.15}><h2 className="show">{c.name}</h2><div className="v show">{val(c.value)} {c.value !== null && <small>{d.unit}</small>}</div></Fit></div>;
  return <div className="col"><div className="f2"><Fit base={38} max={1}><p>{d.prompt}</p></Fit></div><div className="f8 cmps">{side(d.left, false)}<div className="hlq show">{open ? <><span>{d.highLabel}</span><Icon n="up" /><Icon n="down" /><span>{d.lowLabel}</span></> : <Icon n={d.res?.dir === 'eq' ? 'swap' : d.res?.dir === 'hi' ? 'up' : 'down'} />}</div>{side(d.right, true)}</div></div>;
}
/** AUS DER REIHE: links Frage, aktiver Spieler und gewählte Karte, rechts die wachsende, nummerierte Reihe (spaltenweise von oben nach unten). */
function Lineup({ view, round }: SP) {
  const d = round.data, rev = round.reveal, { W } = useCanvas(), rank = d.variant === 'rank', tok = d.media ?? rev?.media, img = (i: number) => media(view, tok, 'i' + i), res = rev ? null : d.res;
  const val = (c: any) => rank ? `Platz ${c.value}` : `${fmt(c.value, d.unit)}${d.unit && !/jahr/i.test(d.unit) && d.unit.length <= 6 ? ' ' + d.unit : ''}`;
  const line: any[] = rev ? rev.items : d.line, n = rank && !rev ? d.total : line.length, at = (i: number) => rev || !rank ? line[i] : d.at[i] ?? null;
  const cols = n <= 7 ? (rev && n > 5 ? 2 : 1) : n <= 14 ? 2 : 3, rows = Math.ceil(n / cols), rowH = 640 / rows, listW = (rev ? W - 96 : (W - 132) * (cols === 3 ? 0.7 : cols === 2 ? 0.62 : 0.52)) / cols, pics = rowH >= 58 && listW > 340, tight = rowH >= 84 && !rev ? listW - 84 - (pics ? rowH : 0) < 440 : listW < 480, fs = Math.min(rowH * (tight ? 0.4 : 0.5), 62);
  const turn = pl(view, res?.pid ?? d.turn), card = rev ? null : res ? [...line, ...d.pool].find((x: any) => x?.i === res.card) ?? null : d.pick !== null ? d.pool.find((x: any) => x.i === d.pick) : null, placed = res && res.card !== null ? res.card : null;
  const list = <div className="lbox"><div className="lends"><span>{rank ? 'Platz 1' : d.lowLabel}</span><i className="arr" /><span>{rank ? `Platz ${rev ? n : d.total}` : d.highLabel}</span></div>
    <div className="lread">↓ Von oben nach unten{cols > 1 ? ', dann in der nächsten Spalte weiter →' : ''}</div>
    <div className="lgrid" style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`, gridTemplateRows: `repeat(${Math.max(rows, n <= 4 ? 4 : rows)},minmax(0,1fr))`, ['--rn' as any]: `${Math.min(rowH * 0.5, 52)}px` }}>{Array.from({ length: n }, (_, i) => { const c = at(i), note = rank ? c?.note : c && val(c); return <div key={c ? 'c' + c.i : i} className={`${c ? (c.open ? 'miss' : 'set') : ''} ${c && c.i === placed ? 'good' : ''}`}><b className="show">{rank && c ? c.value : i + 1}</b>{c?.img && pics && <img src={img(c.i)} alt="" />}{c && <div className={`lt ${tight ? 'two2' : ''}`}><One className="show nm" size={fs}>{c.name}</One>{note && <One className="show va" size={tight ? fs * 0.72 : fs * 0.9}>{note}</One>}</div>}</div>; })}
    </div></div>;
  if (rev) return <div className="col"><div className="f2"><Fit base={44} max={1.1}><h2 className="q qs">{d.prompt}</h2>{d.asof && <p className="mut sm">Stand: {d.asof}</p>}</Fit></div><div className="f8">{list}</div></div>;
  const left = turn ? d.lives[turn.id] ?? 0 : 0;
  return <div className="lu" style={{ gridTemplateColumns: cols === 3 ? '30% 1fr' : cols === 2 ? '38% 1fr' : '48% 1fr' }}><div className="lul"><div className="lq"><Fit base={56} max={1.15} className="left"><h2 className="q">{d.prompt}</h2></Fit></div>
    <div className="lc">{turn && <div className="lwho" style={{ ['--c' as any]: accent(turn.avatar) }}><span className="la"><Avatar a={turn.avatar} bust size={92} mood={res ? (res.ok ? 'jubel' : 'mist') : 'wach'} /></span><One className="show nm" size={64}>{turn.name}</One><span className="lv">{Array.from({ length: d.maxLives }, (_, i) => <i key={i} className={i < left ? '' : res && !res.ok && i === left ? 'lost' : 'x'} />)}</span></div>}
      {!turn ? <div className="lcard idle"><Fit base={60}><span className="show">Alle Karten sind gespielt</span></Fit></div>
        : <div key={`${d.k}.${card?.i ?? '-'}${res ? 'r' : ''}`} className={`lcard ${res && card?.img ? 'side' : ''} ${res ? (res.ok ? 'good' : 'bad') : card ? '' : 'idle'}`}>{card?.img && <img src={img(card.i)} alt="" />}<Fit base={72} max={1.1}><span className="show">{res && !res.ok ? (card ? `${turn.name} hat ${card.name} falsch eingeordnet.` : 'Zeit vorbei!') : card ? card.name : 'Welche Karte?'}</span>{res?.ok && card && <p><b>{val(card)}{card.note ? ` (${card.note})` : ''}</b></p>}{res && (res.out ? <p>{turn.name} scheidet aus</p> : !res.ok ? <p>Ein Leben weg</p> : <p>Passt!</p>)}</Fit></div>}</div></div>{list}</div>;
}
const HCard = ({ c, img, v }: { c: any; img: (i: number) => string; v: string }) => <>{c.img && <img src={img(c.i)} alt="" />}<div className="hn"><Fit base={54} max={1}><span className="show">{c.name}</span></Fit></div><em className="show"><Fit base={62} max={1}>{v}</Fit></em></>;

const ALL: Record<string, (p: SP) => ReactNode> = { geo: Geo, rank: Rank, estimate: Estimate, glitch: Glitch, codebreak: Code, unique: Unique, match: Match, link: Link, vote: Vote, bluff: Bluff, corridor: Corridor, twist: Twist, pixel: Pixel, duel: Duel, arena: Arena, sound: Sound, timeline: Timeline, panic: Panic, impostor: Impostor, hilo: Hilo, lineup: Lineup };
export function Stage(p: SP) { const C = ALL[p.round.mode] as (x: SP) => any; const tok = p.round.mode !== 'link' && p.round.reveal?.solimg;
  return tok ? <Two cols="minmax(0,1fr) 34%"><div className="solwrap"><C {...p} /></div><div className="pix"><img className="clear" src={media(p.view, tok, 'solution')} alt="" /></div></Two> : <C {...p} />; }
