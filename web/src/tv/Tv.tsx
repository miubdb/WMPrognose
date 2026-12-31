// Fernseher: Ablauf der Show auf der Bühne (Canvas). Spielflächen in Stages.tsx, Spielerleiste in Pods.tsx, Bild einrichten in Setup.tsx.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlayerPublic, RoundView, TeamView, View } from '../../../shared/types';
import { BRAND_NAME } from '../../../shared/brand';
import { useGame } from '../net';
import { initAudio, play, setMusic, setSoundEnabled, testTone } from '../ui/audio';
import { Avatar, accent, type Mood } from '../ui/Avatar';
import { Brand } from '../ui/Brand';
import { Icon } from '../ui/Icon';
import { QR, remaining, useBaseUrl, useCountUp, useTick } from '../ui/widgets';
import { Canvas, CanvasBox, Fit, useCanvas, useTvPrefs } from './Canvas';
import { marksOf, notYet } from './marks';
import { gameName, META, Motif, nameOf, rulesOf } from './meta';
import { Bolt, One, Pods, TEAM_COLORS, type PodOpts } from './Pods';
import { goFull, TvSetup } from './Setup';
import { bluffSecs, Stage } from './Stages';

export function Tv({ code }: { code: string }) {
  const { view, conn, serverNow } = useGame('tv', code);
  const [started, setStarted] = useState(false), [setup, setSetup] = useState(false), [prefs, setPrefs] = useTvPrefs();
  const start = () => { initAudio(); setStarted(true); play('start'); if (!document.fullscreenElement) goFull(); };
  useEffect(() => { if (view) setSoundEnabled(view.room.sound); }, [view?.room.sound]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastTest = useRef<number | null>(null);
  useEffect(() => { const v = view?.room.soundTest; if (v === undefined) return; if (lastTest.current === null) { lastTest.current = v; return; } if (v !== lastTest.current) { lastTest.current = v; testTone(); } }, [view?.room.soundTest]);
  useEffect(() => { setMusic(!!view?.room.music?.on && view.room.sound && started && !view?.room.showPaused, view?.room.music?.vol ?? 25); }, [view?.room.music?.on, view?.room.music?.vol, view?.room.sound, view?.room.showPaused, started]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'k' || e.key === 'K') setSetup(s => !s); if (e.key === 'f' || e.key === 'F') goFull(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  useSounds(view, started);
  const tint = view?.round && view.room.phase === 'round' ? META[view.round.mode]?.tint : undefined;
  return (
    <>
      <Canvas prefs={prefs} tint={tint} className={view?.room.reduced ? 'calm' : ''}>
        {!view ? <div className="st"><Fit><div className="logo"><Brand /></div><p className="mut">{conn === 'denied' ? 'Diesen Raum gibt es nicht.' : 'Verbinde …'}</p></Fit></div> : <Screen view={view} serverNow={serverNow} code={code} />}
        {conn !== 'online' && view && <div className="tvconn">Verbindung wird wiederhergestellt …</div>}
        {view?.room.showPaused && <div className="pausetv show">Pause</div>}
        {!started && <div className="gate"><div className="logo"><Brand /></div><button className="gbtn" onClick={start}><Icon n="play" /> Bildschirm starten</button><p>Schaltet Ton und Vollbild ein.</p><button className="glink" onClick={() => setSetup(true)}>Bild einrichten oder Laptop anschließen</button></div>}
      </Canvas>
      {setup && <TvSetup prefs={prefs} onPrefs={setPrefs} onClose={() => setSetup(false)} />}
    </>
  );
}
/** /tv ohne Raum: Bild vorab einrichten. */
export function TvSetupPage() { const [prefs, setPrefs] = useTvPrefs(); return <TvSetup prefs={prefs} onPrefs={setPrefs} onClose={() => { if (history.length > 1) history.back(); else location.href = '/admin'; }} />; }

function useSounds(view: View | null, enabled: boolean) {
  const prev = useRef<{ phase?: string; stage?: string; rid?: string; step?: number; more?: number; buzz?: string | null; tried?: number; res?: boolean }>({});
  useEffect(() => {
    if (!view || !enabled) return;
    const p = prev.current, ph = view.room.phase, r = view.round, st = r?.stage, rid = r?.rid, buzz = r?.buzzer?.active ?? null, tried = r?.buzzer?.tried.length ?? 0, res = !!r?.data?.res;
    if (ph === 'wall' && p.phase !== 'wall') play('open');
    if (ph === 'round' && rid !== p.rid) play(r?.kind === 'final' && r.taskIndex === 0 ? 'final' : 'open');
    if (rid === p.rid) {
      if (buzz && buzz !== p.buzz) play('lock');
      if (tried > (p.tried ?? 0)) play('wrong');
      if ((r?.mode === 'hilo' || r?.mode === 'lineup') && res && !p.res) play(r.data.res.ok === false ? 'wrong' : 'correct');
      if (st && st !== p.stage) { if ((st === 'open' || st === 'bet') && r?.mode !== 'hilo' && r?.mode !== 'lineup') play('start'); if (st === 'locked' || st === 'review') play('lock'); if (st === 'reveal') play(r?.show && notYet(r).length ? 'lock' : Object.values(r?.results ?? {}).some(x => x > 0) ? 'correct' : 'wrong'); }
    }
    const more = r?.show?.n; if (rid === p.rid && st === 'reveal' && p.stage === 'reveal' && more !== undefined && p.more !== undefined && more > p.more) play(r!.mode === 'geo' && more >= r!.show!.of ? 'correct' : 'pick');
    if (ph === 'scoreboard' && p.phase !== 'scoreboard') play('points');
    if (ph === 'ceremony' && view.ceremony && p.step !== view.ceremony.step) play(view.ceremony.step >= view.ceremony.steps - 1 ? 'win' : 'points');
    prev.current = { phase: ph, stage: st, rid, step: view.ceremony?.step, buzz, tried, res, more };
  }, [view, enabled]);
}
function Screen({ view, serverNow, code }: { view: View; serverNow: () => number; code: string }) {
  switch (view.room.phase) {
    case 'lobby': return <Lobby view={view} code={code} />;
    case 'intro': return <Welcome view={view} />;
    case 'wall': return <Wall view={view} />;
    case 'round': return view.round ? <RoundScreen view={view} round={view.round} serverNow={serverNow} /> : null;
    case 'scoreboard': return <Board view={view} />;
    case 'ceremony': case 'ended': return <Ceremony view={view} />;
  }
}

function Lobby({ view, code }: { view: View; code: string }) {
  const { base, ready } = useBaseUrl(), shown = base.replace(/^https?:\/\//, '');
  return <><Motif /><div className="st lobby"><div className="lb1"><Fit align="center" base={44} max={1.3} className="left"><div className="logo"><Brand /></div><p>Mit dem Handy scannen und mitspielen</p><div className="code show">{code}</div>{ready && base && <p className="mut sm">oder {shown} öffnen und Code eingeben</p>}</Fit></div>
    <div className="qrbox">{ready && base ? <QR text={`${base}/play/${code}`} size={400} /> : <Fit base={40}><p>{ready ? 'Kein WLAN gefunden. Verbinde den Laptop mit dem Netzwerk und lade die Seite neu.' : 'Adresse wird ermittelt …'}</p></Fit>}</div></div>
    {view.players.length ? <Pods view={view} o={{ noScore: true, ticks: false, appear: 0.01 }} /> : <div className="empty">Noch ist niemand da. Wer traut sich zuerst?</div>}</>;
}
function Welcome({ view }: { view: View }) {
  return <><Motif /><div className="st"><Fit base={60} max={1.3}>{view.room.brand?.title && view.room.brand.title !== BRAND_NAME ? <h1 className="show huge">{view.room.brand.title}</h1> : <div className="logo"><Brand /></div>}{view.room.brand?.tagline && <p className="mut">{view.room.brand.tagline}</p>}<p>{view.players.length} Spieler, ein Sieger. Los geht’s!</p></Fit></div><Pods view={view} share={0.4} o={{ noScore: true, appear: 0.35, mood: Object.fromEntries(view.players.map(p => [p.id, 'jubel' as Mood])) }} /></>;
}
function Wall({ view }: { view: View }) {
  const w = view.wall!, picker = view.players.find(p => p.id === w.pickerId), n = w.tiles.length, { W, H } = useCanvas();
  const cols = [1, 2, 3, 4, 5, 6].reduce((b, c) => { const f = (x: number) => { const cw = (W - 112) / x, rh = (H * 0.5) / Math.ceil(n / x); return Math.min(cw / 3, rh) - (x * Math.ceil(n / x) - n) * 4; }; return f(c) > f(b) ? c : b; }, 1);
  return <><Motif /><div className="tvtop"><h1 className="show">Spielwand</h1><span className="sp" />{picker && <p className="pick"><b style={{ color: accent(picker.avatar) }}>{picker.name}</b> wählt das nächste Spiel</p>}</div>
    <div className="st"><div className="wallg" style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>{w.tiles.map(t => { const win = view.players.find(p => p.id === t.winner), title = t.title && t.title.toUpperCase() !== (t.mode ? nameOf(t.mode).toUpperCase() : '') ? t.title : ''; return <div key={t.id} className={`tile2 ${t.status === 'played' ? 'done' : t.status === 'selected' ? 'hit' : ''}`}><Icon n={t.mode ?? 'quest'} /><Fit base={46} max={1} className="left"><b className="show">{t.mode ? nameOf(t.mode) : t.title}</b>{t.mode && title && <small>{title}</small>}</Fit>{win && <span className="wa"><Avatar a={win.avatar} bust size="100%" mood="jubel" /></span>}</div>; })}</div></div>
    <Pods view={view} o={{ on: picker ? [picker.id] : [] }} /></>;
}

function TopTimer({ round, serverNow }: { round: RoundView; serverNow: () => number }) {
  useTick(200); const s = remaining(round, serverNow), last = useRef<number | null>(null);
  useEffect(() => { if (s !== null && s !== last.current) { last.current = s; if (s > 0 && s <= 5 && round.pausedLeft === null) play('tick'); } });
  if (s === null || !round.stageSeconds) return null;
  return <div className={`tm2 show ${s <= 5 ? 'hot' : ''}`}><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" /><circle cx="50" cy="50" r="44" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - Math.min(1, s / round.stageSeconds)} /></svg><span>{s}</span></div>;
}
function Top({ round, right }: { round: RoundView; right?: ReactNode }) {
  const c = round.scoredCount;
  return <div className="tvtop"><Icon n={round.mode} /><h1 className="show">{gameName(round)}</h1><span className="sp" />{round.practice ? <span className="probe">Proberunde</span> : c > 1 && <div className="prog"><span>{round.scoredIndex} von {c}</span>{c <= 8 && Array.from({ length: c }, (_, i) => <i key={i} className={i + 1 < round.scoredIndex ? 'd' : i + 1 === round.scoredIndex ? 'n' : ''} />)}</div>}{right}</div>;
}
/** Auslosung des nächsten Spiels: Das Ergebnis steht fest, die Trommel macht es spannend. Startet der Showmaster früher, ist sie sofort weg. */
function Reel({ round, onDone }: { round: RoundView; onDone: () => void }) {
  const list = useMemo(() => { const k = Object.keys(META).filter(x => x !== 'codebreak' && x !== round.mode), o = Array.from({ length: 27 }, (_, i) => k[(i * 7 + round.taskIndex + round.tileId.length * 3) % k.length]); o[23] = round.mode; return o; }, [round.tileId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [s, setS] = useState(0);
  useEffect(() => { const t = [setTimeout(() => setS(1), 60), setTimeout(() => { setS(2); play('pick'); }, 3900), setTimeout(onDone, 5600)]; return () => t.forEach(clearTimeout); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={`st reel ${s === 2 ? 'land' : ''}`}><h2 className="show">{round.kind === 'surprise' ? 'Überraschung!' : 'Was kommt jetzt?'}</h2><div className="drum"><div className="win" /><ul style={{ transform: `translateY(${s ? -23 * 150 : 0}px)`, transition: s === 1 ? 'transform 3.7s cubic-bezier(.12,.72,.08,1)' : 'none' }}>{list.map((k, i) => <li key={i} className={`show ${i === 23 ? 'hit' : ''}`}><Icon n={k} /><span>{i === 23 ? gameName(round) : nameOf(k)}</span></li>)}</ul></div></div>;
}
function Explain({ round }: { round: RoundView }) {
  const fin = round.kind === 'final' && round.mode !== 'vote' && round.taskIndex === 0;
  return <div className="st expl"><div className="ei"><Icon n={fin ? 'cup' : round.mode} size="100%" /></div><Fit base={48} max={1.25} className="left"><h1 className="show">{fin ? 'Das Finale' : gameName(round)}</h1><ul>{(fin ? [`${round.scoredCount} Aufgaben, und es geht um richtig viele Punkte.`, 'Der Punktestand bleibt bis zum Schluss geheim.', `Los geht es mit: ${gameName(round)}`] : rulesOf(round)).map(r => <li key={r}>{r}</li>)}</ul>{round.practice ? <span className="probe">Erst eine Proberunde ohne Punkte</span> : !round.facts && <p className="gold">Bis zu {round.points} Punkte{round.scoredCount > 1 && !fin ? ' pro Aufgabe' : ''}</p>}</Fit></div>;
}
/** Vor dem Finale: eigener Bildschirm, bis der Showmaster weitergeht. */
function FinalCard({ round }: { round: RoundView }) {
  return <div className="st fincard"><Fit base={78} max={1.5}><h1 className="show huge">DAS FINALE</h1><i className="finline" /><h2 className="show gold">{gameName(round)}</h2></Fit></div>;
}
/** Ab der zweiten Frage keine Regeln mehr: nur kurz ansagen, was kommt. */
function Announce({ round }: { round: RoundView }) {
  return <div className="st"><Fit base={70} max={1.4}><p className="mut">{gameName(round)}</p><h1 className="show huge">{round.practice ? 'Noch eine Probe' : round.scoredIndex === 1 ? 'Jetzt zählt es!' : `Frage ${round.scoredIndex} von ${round.scoredCount}`}</h1>{round.practice && <span className="probe">Punkte zählen nicht</span>}</Fit></div>;
}
/** Kartenfragen: Die Uhr startet erst, wenn die Karten auf den Handys da sind. */
const Loading = ({ round, view }: { round: RoundView; view: View }) => round.data?.wait ? <div className="tvload">Karten werden geladen … {view.players.length - round.data.wait.length} von {view.players.length} bereit</div> : null;
/** Spiele, in denen reihum gelegt wird und jeder Leben hat. */
const byTurn = (r: RoundView) => r.mode === 'lineup' || r.mode === 'hilo' && r.data?.variant === 'place';
/** Spiele mit großer Fläche: Platz über den Pulten nur, wenn dort etwas steht. */
const BIG = new Set(['geo', 'glitch', 'pixel', 'lineup', 'match', 'rank', 'bluff']);
const WORTH = new Set(['link', 'twist', 'pixel', 'sound']);
function podOpts(view: View, round: RoundView): PodOpts {
  const d = round.data ?? {}, rev = round.reveal, marks = marksOf(view, round), b = round.buzzer, mood: Record<string, Mood> = {}, on: string[] = []; let dim = false, out: string[] = [];
  if (rev) for (const p of view.players) { const v = round.results?.[p.id] ?? 0; mood[p.id] = v > 0 ? 'jubel' : v < 0 || marks[p.id]?.tone === 'w' ? 'mist' : 'ruhig'; }
  else {
    if (b?.on) { for (const i of b.tried) mood[i] = 'mist'; out = b.tried; if (b.active) { on.push(b.active); dim = true; } }
    if (round.mode === 'duel' && round.stage === 'bet') { on.push(...d.duelists); dim = true; }
    if (round.mode === 'panic') on.push(d.defuser);
    if (byTurn(round)) { if (d.turn) on.push(d.turn); out = Object.keys(d.lives ?? {}).filter(i => d.lives[i] <= 0); if (d.res) mood[d.res.pid] = d.res.ok ? 'jubel' : 'mist'; }
    if (round.mode === 'hilo' && d.variant === 'compare' && d.res) for (const p of view.players) mood[p.id] = d.res.right.includes(p.id) ? 'jubel' : 'mist';
    if (round.mode === 'arena') { out = view.players.filter(p => d.alive && !d.alive.includes(p.id)).map(p => p.id); for (const i of out) mood[i] = 'mist'; }
  }
  const wait = notYet(round); if (rev && round.show && round.mode === 'geo' && rev.guesses.length) { const cur = rev.guesses[wait.length]; if (cur) on.push(cur.pid); }
  return { wait, marks, mood, on, dim, out, delta: rev ? round.results : undefined, practice: round.practice, lives: !rev && byTurn(round) ? d.lives : undefined, maxLives: d.maxLives, ticks: !rev && !b?.on && ['open', 'bet'].includes(round.stage) && !byTurn(round) && !(round.mode === 'hilo' && round.stage === 'bet') && !(round.mode === 'arena' && round.stage === 'bet') && round.mode !== 'panic', bubbles: !!rev || !BIG.has(round.mode) || Object.keys(marks).length > 0 };
}
export function RoundScreen({ view, round, serverNow, still }: { view: View; round: RoundView; serverNow: () => number; still?: boolean }) {
  const [reeled, setReeled] = useState(still || view.room.reduced ? round.tileId : ''), first = round.stage === 'intro' && !round.quick && round.taskIndex === 0 && round.kind !== 'final';
  useEffect(() => { if (round.stage !== 'intro') setReeled(round.tileId); }, [round.stage, round.tileId]);
  if (round.card) return <><Motif /><FinalCard round={round} /><Pods view={view} share={0.36} o={{ noScore: true, mood: Object.fromEntries(view.players.map(p => [p.id, 'wach' as Mood])) }} /></>;
  if (round.rules) return <><Motif k={round.mode} /><Explain round={round} /><Pods view={view} share={0.24} /></>;
  if (round.stage === 'intro') return round.quick ? <><Motif k={round.mode} /><Announce round={round} /><Loading round={round} view={view} /><Pods view={view} share={0.24} /></> : first && reeled !== round.tileId && view.room.format !== 'wall' ? <><Motif /><Reel key={round.tileId} round={round} onDone={() => setReeled(round.tileId)} /><Pods view={view} o={{ mood: {} }} share={0.24} /></> : <><Motif k={round.mode} /><Explain round={round} /><Loading round={round} view={view} /><Pods view={view} share={0.24} /></>;
  const late = round.mode === 'bluff' && round.reveal && !still && !view.room.reduced ? bluffSecs(round.reveal) : undefined;
  const inWorth = WORTH.has(round.mode) && round.stage === 'open';
  return <><Motif k={round.mode} /><Top round={round} right={round.stage !== 'reveal' && !((round.mode === 'hilo' || round.mode === 'lineup') && round.stage === 'bet') && !round.buzzer?.active ? <TopTimer round={round} serverNow={serverNow} /> : undefined} />
    <div className={`st m-${round.mode} s-${round.stage} ${inWorth ? 'w' : ''}`} key={round.rid + (round.reveal && round.mode !== 'geo' ? 'r' : '')}><Stage view={view} round={round} serverNow={serverNow} still={still || view.room.reduced} /></div>
    <Pods view={view} o={podOpts(view, round)} share={BIG.has(round.mode) ? 0.2 : 0.25} late={late} /><Bolt round={round} view={view} /></>;
}
/** Standbild einer Runde (Vorschau in der Vorbereitung). */
export function TvStill({ view }: { view: View }) { return <CanvasBox tint={view.round ? META[view.round.mode]?.tint : undefined}>{view.round && <RoundScreen view={view} round={view.round} serverNow={() => view.now} still />}</CanvasBox>; }

interface Row { id: string; name: string; score: number; prev: number; /** Platz jetzt und beim vorigen Zwischenstand (fehlt beim ersten) */ place?: number; was?: number; c: string; p?: PlayerPublic; t?: TeamView }
function Ranks({ rows, move, duo, max = duo ? 116 : 170 }: { rows: Row[]; move: boolean; duo?: boolean; max?: number }) {
  const [ph, setPh] = useState(move ? 0 : 1); useEffect(() => { if (!move) return; const t = setTimeout(() => setPh(1), 1300); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const n = rows.length, before = rows.slice().sort((a, b) => b.prev - a.prev || rows.indexOf(a) - rows.indexOf(b)), order = ph ? rows : before, top = Math.max(1, ...rows.map(r => Math.max(r.score, r.prev))), low = Math.min(0, ...rows.map(r => Math.min(r.score, r.prev))), { H } = useCanvas(), h = Math.min(max, (H * 0.76) / n);
  return <div className="ranks" style={{ height: h * n }}>{rows.map(r => <RankRow key={r.id} r={r} i={order.indexOf(r)} h={h} ph={ph} top={top} low={low} up={r.was && r.place ? r.was - r.place : null} />)}</div>;
}
function RankRow({ r, i, h, ph, top, low, up }: { r: Row; i: number; h: number; ph: number; top: number; low: number; up: number | null }) {
  const v = useCountUp(r.score, r.prev, ph === 1, 1300), s = ph ? v : r.prev, span = top - low, zero = (-low / span) * 100, w = Math.max(0.6, (Math.abs(s) / span) * 100), pos = ph ? r.place ?? i + 1 : r.was ?? i + 1;
  return <div className={`rr ${pos === 1 ? 'first' : ''} ${ph && up ? (up > 0 ? 'rise' : 'fall') : ''}`} style={{ top: i * h, height: h - 10, fontSize: h * 0.5, zIndex: up && up > 0 ? 2 : 1, ['--c' as any]: r.c }}><b className="show">{pos}</b><em className={ph && up !== null ? (up > 0 ? 'u' : up < 0 ? 'd' : 's') : ''}>{ph && up !== null ? up ? <><Icon n={up > 0 ? 'up' : 'down'} />{Math.abs(up)}</> : '–' : ''}</em><span className="ra" style={{ height: h - 10 }}>{r.p ? <Avatar a={r.p.avatar} bust size="100%" mood={ph && up && up > 0 ? 'jubel' : 'ruhig'} /> : <Icon n="users" size="70%" />}</span><One className="show nm" size={h * 0.46}>{r.name}</One><div><i className={s < 0 ? 'neg' : ''} style={{ left: `${s < 0 ? zero - w : zero}%`, width: `${w}%` }} />{low < 0 && <u style={{ left: `${zero}%` }} />}</div><strong className={`show ${s < 0 ? 'neg' : ''}`}>{s.toLocaleString('de-DE')}</strong></div>;
}
const playerRows = (view: View, st: { id: string; score: number; prev: number }[]): Row[] => st.flatMap(s => { const p = view.players.find(x => x.id === s.id); return p ? [{ ...s, name: p.name, p, c: accent(p.avatar) }] : []; });
function Board({ view }: { view: View }) {
  const b = view.scoreboard!, teams: Row[] = (b.teams ?? []).flatMap((s: any) => { const t = view.room.teams?.find(x => x.id === s.id); return t ? [{ id: t.id, name: t.name, score: s.score, prev: s.prev, c: TEAM_COLORS[t.color], t }] : []; });
  const size = (id: string) => view.players.filter(p => p.teamId === id).length, uneven = new Set(teams.map(t => size(t.id))).size > 1;
  return <><Motif /><div className="tvtop"><Icon n="cup" /><h1 className="show">{b.title}</h1></div><div className={`st center ${teams.length ? 'duoboard' : ''}`}>{teams.length > 0 && <div><Ranks rows={teams} move duo max={150} />{uneven && <p className="percap">Gewertet: Punkte pro Kopf</p>}</div>}<Ranks rows={playerRows(view, b.standings)} move duo={teams.length > 0} /></div></>;
}
function Ceremony({ view }: { view: View }) {
  const c = view.ceremony!, k = c.steps - 5, n = c.standings.length, open = c.step <= k ? 0 : c.step === k + 1 ? Math.max(0, n - 3) : c.step === k + 2 ? Math.max(0, n - 2) : c.step === k + 3 ? n - 1 : n, won = c.step >= c.steps - 1;
  const rows = playerRows(view, c.standings.map(s => ({ id: s.id, score: s.score, prev: s.score - s.delta })));
  if (c.step <= k) return <><Motif /><div className="tvtop"><Icon n="cup" /><h1 className="show">{c.stepTitle}</h1></div><div className="st center"><Ranks key={c.step} rows={rows} move={c.step > 0} /></div></>;
  const team = won && c.teams?.[0] ? view.room.teams?.find(t => t.id === c.teams![0].id) : null, pod = [1, 0, 2].filter(i => rows[i]), low = rows.slice(3);
  return <><Motif />{won && !view.room.reduced && <div className="confbox">{Array.from({ length: 70 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 14) * 0.25}s`, animationDuration: `${3 + (i % 5) * 0.5}s`, background: BG[i % BG.length] }} />)}</div>}
    <div className="wt"><Fit base={96} max={1.1}><h1 className="show">{won ? (team ? `${team.name} gewinnt!` : `${rows[0]?.name} gewinnt!`) : c.stepTitle}</h1>{won && (view.room.brand?.winner || view.room.brand?.winnerLine) && <p className="mut sm">{[view.room.brand?.winner, view.room.brand?.winnerLine].filter(Boolean).join(' · ')}</p>}</Fit></div>
    <div className="st podium"><div className="steps" style={{ gridTemplateColumns: pod.map(i => (i === 0 ? '1.2fr' : '1fr')).join(' ') }}>{pod.map(i => { const r = rows[i], vis = n - (i + 1) < open; return <div key={r.id} className={`stp2 p${i + 1} ${vis ? '' : 'hid'}`} style={{ ['--c' as any]: r.c }}><div className="sa">{vis && r.p && <Avatar a={r.p.avatar} bust size="100%" mood={i === 0 ? 'jubel' : 'wach'} />}</div><div className="bl"><b className="show pl">{i + 1}</b>{vis && <><One className="show nm" size={64}>{r.name}</One><span>{r.score.toLocaleString('de-DE')} Punkte</span></>}</div></div>; })}</div>
      {low.length > 0 && <div className="low">{low.map((r, i) => { const vis = n - (i + 4) < open; return <div key={r.id} style={{ visibility: vis ? 'visible' : 'hidden' }}><b className="show">{i + 4}</b>{r.p && <Avatar a={r.p.avatar} size={76} />}<One className="show nm" size={46}>{r.name}</One><strong className="show">{r.score.toLocaleString('de-DE')}</strong></div>; })}</div>}</div></>;
}
const BG = ['#f5b82e', '#56b9ff', '#ff7cc0', '#c3e35a', '#f7f5ff'];
