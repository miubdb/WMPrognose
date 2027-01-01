// Showmaster-Handy: oben Stand und Uhr, in der Mitte nur das Nötige für diesen Moment, unten der nächste Schritt.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Action, BuzzerOpts, PlayerPublic, RoundView, View } from '../../../shared/types';
import { BUZZER_MODES, DEFAULT_BUZZER } from '../../../shared/validate';
import { store, useGame, useWakeLock } from '../net';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { QR, remaining, useBaseUrl, useTick } from '../ui/widgets';
import { gameName, nameOf, rulesOf } from '../tv/meta';
import { TEAM_COLORS } from '../tv/Pods';
import { nameOfPid, Wait } from '../phone/parts';
import { Check, HostLogin, pinFromHash, PICK_RULES, Seg, type HostSession } from './Login';
import { Review } from './Review';
import '../phone/phone.css';
import './host.css';

const SK = 'outplay.host', de = (n: number) => n.toLocaleString('de-DE'), signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + de(Math.abs(n));
type Run = (a: Action) => Promise<boolean>;
interface Ctx { view: View; run: Run; busy: boolean; serverNow: () => number }
const ERR: Record<string, string> = { review_needed: 'Prüf zuerst die offenen Antworten.', no_players: 'Es ist noch niemand da.', nothing_to_undo: 'Hier gibt es nichts zurückzunehmen.', paused: 'Die Show ist pausiert.', network: 'Keine Verbindung zum Laptop.', practice: 'In der Proberunde gibt es keine Punkte.' };

export function Host({ code }: { code?: string }) {
  const [sess, setSess] = useState<HostSession | null>(() => { const s = store.get<HostSession>(SK); return s && !pinFromHash() && (!code || s.code === code) && !new URLSearchParams(location.search).has('abend') ? s : null; });
  /* QR-Code vom Laptop gescannt: neu anmelden, auch wenn hier noch eine alte Anmeldung liegt */
  if (!sess) return <HostLogin code={code} onSession={s => { store.set(SK, s); if (location.search) history.replaceState(null, '', '/host'); setSess(s); }} />;
  return <Panel key={sess.key} sess={sess} onLeave={() => { store.del(SK); setSess(null); }} onKey={hk => { const s = { ...sess, key: hk }; store.set(SK, s); setSess(s); }} />;
}
type Sheet = null | { k: 'more' } | { k: 'people' } | { k: 'player'; pid: string } | { k: 'tv' } | { k: 'link' };
/** Nur ein Gerät mit Maus (der Laptop) zeigt den Showmaster-Code; der Fernseher bekommt die PIN vom Server gar nicht erst. */
const isLaptop = () => matchMedia('(hover:hover) and (pointer:fine)').matches;

function Panel({ sess, onLeave, onKey }: { sess: HostSession; onLeave: () => void; onKey: (k: string) => void }) {
  const { view, conn, act, serverNow } = useGame('host', sess.code, sess.key), [busy, setBusy] = useState(false), [toast, setToast] = useState(''), [sheet, setSheet] = useState<Sheet>(null), lock = useRef(false); useWakeLock(true);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);
  const run: Run = async a => { if (lock.current) return false; lock.current = true; setBusy(true); const r = await act(a); lock.current = false; setBusy(false); if (!r.ok) setToast(ERR[r.err ?? ''] ?? 'Das geht gerade nicht.'); return r.ok; };
  if (conn === 'denied' || conn === 'kicked') return <div className="ph hs"><Wait icon="lock" t={conn === 'kicked' ? 'Ein anderes Gerät führt jetzt durch die Show' : 'Diese Show gibt es nicht mehr'} /><div className="ask-f"><button className="p-btn" onClick={onLeave}>Neu anmelden</button></div></div>;
  if (!view) return <div className="ph hs"><Wait icon="wifi" t="Verbinde …" s={`Raum ${sess.code}`} /></div>;
  if (view.desk) return <Desk view={view} online={conn === 'online'} take={async () => { const r = await act({ k: 'desk.takeover' } as any); if (r.ok && r.info?.hostKey) onKey(r.info.hostKey); }} onLeave={onLeave} />;
  const c: Ctx = { view, run, busy, serverNow }, ph = view.room.phase, r = view.round, paused = view.room.showPaused, live = ph !== 'lobby' && ph !== 'ended';
  return <div className="ph hs">
    <header className="p-top"><div className="h-act"><b>{ph === 'round' && r ? gameName(r) : ph === 'lobby' ? `Raum ${view.room.code}` : view.room.act}</b><small>{ph === 'round' && r ? `${r.practice ? 'Proberunde' : `Frage ${r.scoredIndex} von ${r.scoredCount}`} · ${view.room.act}` : ph === 'lobby' ? `${view.players.length} Spieler` : ''}</small></div><span className="sp" />{ph === 'round' && r && <Clock r={r} serverNow={serverNow} />}{!live && <button type="button" className="p-ic" aria-label="Spieler und Punkte" onClick={() => setSheet({ k: 'people' })}><Icon n="users" /></button>}<button type="button" className="p-ic" aria-label="Mehr" onClick={() => setSheet({ k: 'more' })}><Icon n="more" /></button></header>
    {conn !== 'online' && <p className="p-conn" role="status">Verbindung wird wiederhergestellt …</p>}
    {paused ? <div className="ask"><Wait icon="pause" t="Show pausiert" s="Alle Uhren stehen still." /><Foot c={c} main={{ t: 'Show fortsetzen', a: { k: 'h.showPause', paused: false } }} /></div>
      : ph === 'lobby' ? <Lobby c={c} open={setSheet} /> : ph === 'intro' ? <Simple c={c} icon="users" t="Vorstellung läuft" s="Die Spieler werden auf dem Fernseher vorgestellt." main={{ t: 'Zum ersten Spiel', a: { k: 'h.introDone' } }} />
      : ph === 'wall' ? <WallHost c={c} /> : ph === 'scoreboard' ? <div className="ask"><div className="ask-b"><h2 className="ask-q">{view.scoreboard?.title}</h2><People c={c} onPick={pid => setSheet({ k: 'player', pid })} /></div><Foot c={c} main={{ t: 'Weiter', s: view.host?.planNext, a: { k: 'h.continue' } }} /></div>
      : ph === 'ceremony' ? <Simple c={c} icon="cup" t={view.ceremony!.stepTitle} s={`Siegerehrung, Schritt ${view.ceremony!.step + 1} von ${view.ceremony!.steps}`} main={view.ceremony!.step < view.ceremony!.steps - 1 ? { t: 'Weiter', a: { k: 'h.ceremonyNext' } } : { t: 'Show beenden', a: { k: 'h.end' } }} />
      : ph === 'ended' ? <div className="ask"><Wait icon="check" t="Das war’s!" s="Danke fürs Moderieren. Der Endstand bleibt auf dem Fernseher stehen." /><Foot c={c}><button className="p-btn sec" onClick={onLeave}>Neue Show vorbereiten</button></Foot></div>
      : r?.rules ? <div className="ask"><div className="ask-b"><h2 className="ask-q">Die Regeln stehen auf dem Fernseher</h2><ul className="h-rules">{rulesOf(r).map((x, i) => <li key={i}>{x}</li>)}</ul></div><Foot c={c} main={{ t: 'Weiterspielen', s: r.stage !== 'reveal' && r.stage !== 'intro' ? 'Die Uhr steht so lange still' : undefined, a: { k: 'h.rules', show: false } }} /></div>
      : r ? <Round key={r.tileId} c={c} r={r} /> : null}
    {live && <Quick c={c} points={() => setSheet({ k: 'people' })} say={setToast} />}
    {toast && <div className="h-toast" role="alert">{toast}</div>}
    {sheet && <div className="h-sheet" role="dialog" aria-modal="true"><div className="h-sh"><b>{sheet.k === 'more' ? 'Mehr' : sheet.k === 'tv' ? 'Fernseher verbinden' : sheet.k === 'link' ? 'Showmaster-Handy verbinden' : 'Spieler und Punkte'}</b><button type="button" className="p-ic" aria-label="Schließen" onClick={() => setSheet(null)}><Icon n="x" /></button></div>
      {sheet.k === 'more' ? <More c={c} close={() => setSheet(null)} open={setSheet} onLeave={onLeave} /> : sheet.k === 'tv' ? <TvSheet code={view.room.code} on={view.host?.tvs ?? 0} /> : sheet.k === 'link' ? <LinkSheet code={view.room.code} pin={view.host?.pin ?? ''} /> : sheet.k === 'player' ? <PlayerSheet key={sheet.pid} c={c} pid={sheet.pid} back={() => setSheet({ k: 'people' })} /> : <div className="ask-b"><People c={c} onPick={pid => setSheet({ k: 'player', pid })} />{!view.players.length && <p className="ask-h">Noch ist niemand da.</p>}</div>}</div>}
  </div>;
}
function Clock({ r, serverNow }: { r: RoundView; serverNow: () => number }) { useTick(200); const s = remaining(r, serverNow); if (s === null || r.stage === 'reveal' || r.stage === 'intro') return null; return <b className={`p-time ${s <= 5 && r.pausedLeft === null ? 'hot' : ''} ${r.pausedLeft !== null ? 'stop' : ''}`}>{s}</b>; }

// ---- Fußzeile: großer nächster Schritt, Rückgängig, Automatik
interface Step { t: string; s?: string; a?: Action; do?: () => void; off?: boolean }
/** Der Hauptknopf reagiert kurz nach einem Wechsel nicht – so löst ein versehentlicher Doppeltipp nicht gleich den nächsten Schritt aus. */
function Foot({ c, main, children }: { c: Ctx; main?: Step; children?: ReactNode }) {
  const { view, run, busy, serverNow } = c, r = view.round, key = [view.room.phase, view.ceremony?.step, view.room.showPaused, r?.rid, r?.stage, r?.data?.q, r?.data?.k].join('|'), [ready, setReady] = useState(false), au = view.room.auto; useTick(500);
  useEffect(() => { setReady(false); const t = setTimeout(() => setReady(true), 450); return () => clearTimeout(t); }, [key]);
  const left = au?.on && au.at ? Math.max(0, Math.ceil((au.at - serverNow()) / 1000)) : null, go = r?.stage === 'intro' && r.goAt ? Math.max(0, Math.ceil((r.goAt - serverNow()) / 1000)) : null;
  return <div className="ask-f">{children}{main && <button type="button" className="p-btn h-main" disabled={busy || main.off || !ready} onClick={() => (main.do ? main.do() : main.a && run(main.a))}><span>{main.t}{main.s && <small>{main.s}</small>}</span>{(left ?? go) !== null && !main.off && <i>{left ?? go}</i>}</button>}
    {left !== null && <div className="h-row"><button type="button" className="h-sm" disabled={busy} onClick={() => run({ k: 'h.hold' })}><Icon n="pause" /><span>Automatik anhalten</span></button></div>}</div>;
}
function Simple({ c, icon, t, s, main }: { c: Ctx; icon: string; t: string; s?: string; main: Step }) { return <div className="ask"><Wait icon={icon} t={t} s={s} /><Foot c={c} main={main} /></div>; }

function Lobby({ c, open }: { c: Ctx; open: (s: Sheet) => void }) {
  const { view, run } = c, nb = useBaseUrl(), url = `${nb.base || location.origin}/play/${view.room.code}`, teams = view.room.teams;
  return <div className="ask"><div className="ask-b">
    {view.room.test && <p className="h-warn">Testshow mit virtuellen Spielern. Sie zählt nicht zur Fragenhistorie.</p>}
    <Links c={c} />{view.host?.group && <p className="ask-h">Spielgruppe: <b>{view.host.group}</b></p>}
    {nb.loopback && nb.ready && !nb.base && <p className="h-warn">Der Laptop ist mit keinem Netzwerk verbunden. Ohne WLAN können die Handys nicht mitspielen.</p>}
    {nb.ambiguous && <p className="h-warn">Der Laptop hat mehrere Netzwerke. Falls Handys die Seite nicht öffnen: JANIQUIZITION neu starten und das richtige WLAN auswählen.</p>}
    {!view.players.length && <div className="h-join"><QR text={url} size={150} /><p>Diesen Code scannen alle Mitspieler. Er steht auch groß auf dem Fernseher.</p></div>}
    {view.players.length > 0 && <People c={c} onPick={pid => open({ k: 'player', pid })} noScore />}
    <Seg label="Wertung" v={teams?.length ?? 0} set={(n: number) => run({ k: 'h.teams', n })} o={[{ id: 0, t: 'Einzeln' }, { id: 2, t: '2 Teams' }, { id: 3, t: '3 Teams' }, { id: 4, t: '4 Teams' }]} />
    {teams && view.players.length > 0 && <p className="ask-h">Tippe auf einen Spieler, um das Team zu wechseln.</p>}
    {teams && <div className="h-f"><span>Teamnamen</span><div className="h-teams">{teams.map(t => <TeamName key={t.id} t={t} save={name => run({ k: 'h.teamName', teamId: t.id, name })} />)}</div></div>}
    {isLaptop() && <button type="button" className="p-btn sec" onClick={() => open({ k: 'link' })}><Icon n="phone" /> Showmaster-Handy verbinden</button>}
    <button type="button" className="p-btn sec" onClick={() => open({ k: 'tv' })}><Icon n="tv" /> Fernseher verbinden</button></div>
    <Foot c={c} main={{ t: 'Show starten', s: view.players.length ? undefined : 'Es ist noch niemand da', off: !view.players.length, a: { k: 'h.startShow' } }} /></div>;
}
/** Wer ist verbunden? Fernseher, dieses Gerät und die Handys auf einen Blick. */
function Links({ c }: { c: Ctx }) {
  const { view } = c, tv = view.host?.tvs ?? 0, on = view.players.filter(p => p.connected).length, n = view.players.length, off = view.players.filter(p => !p.connected).map(p => p.name);
  const L = (i: string, t: string, ok: boolean, s: string) => <div className={ok ? 'ok' : 'no'}><Icon n={i} /><b>{t}</b><small>{s}</small></div>;
  return <><div className="h-links">{L('tv', 'Fernseher', tv > 0, tv ? 'verbunden' : 'fehlt')}{L('gear', 'Showmaster', true, isLaptop() ? 'dieser Laptop' : 'dieses Handy')}{L('phone', 'Spieler', n > 0 && on === n, n ? `${on} von ${n}` : 'noch niemand')}</div>{off.length > 0 && <p className="ask-h">Getrennt: {off.join(', ')}</p>}</>;
}
/** Speichert beim Verlassen des Feldes; ein leerer Name bleibt der alte. */
function TeamName({ t, save }: { t: { id: string; name: string; color: number }; save: (n: string) => unknown }) {
  const [v, setV] = useState(t.name); useEffect(() => setV(t.name), [t.name]);
  const done = () => { const n = v.trim(); if (!n) setV(t.name); else if (n !== t.name) void save(n); };
  return <input className="p-in" aria-label={`Name von ${t.name}`} value={v} maxLength={14} enterKeyHint="done" style={{ borderColor: TEAM_COLORS[t.color] }} onChange={e => setV(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
/** Schnellzugriff während der Show. Überspringen braucht einen zweiten Tipp und lässt sich zurücknehmen. */
function Quick({ c, points, say }: { c: Ctx; points: () => void; say: (t: string) => void }) {
  const { view, run, busy } = c, R = view.room, r = R.phase === 'round' && !R.showPaused ? view.round : null, u = view.host?.undo, [ask, setAsk] = useState('');
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(''), 3500); return () => clearTimeout(t); }, [ask]); useEffect(() => setAsk(''), [r?.rid]);
  const sure = (k: string, a: Action) => { if (ask === k) { setAsk(''); void run(a); } else setAsk(k); };
  const B = (k: string, i: string, t: string, l: string, on: () => void, off = false) => <button key={k} type="button" aria-label={ask === k ? `${l}: noch einmal tippen` : l} className={ask === k ? 'sure' : ''} disabled={busy || off} onClick={on}><Icon n={i} /><span>{ask === k ? 'Sicher?' : t}</span></button>;
  return <nav className="h-quick" aria-label="Schnellzugriff">
    {B('pause', R.showPaused ? 'play' : 'pause', R.showPaused ? 'Fortsetzen' : 'Pause', R.showPaused ? 'Show fortsetzen' : 'Pause machen', () => void run({ k: 'h.showPause', paused: !R.showPaused }))}
    {B('pts', 'pts', 'Punkte', 'Spieler und Punkte', points)}
    {B('undo', 'undo', 'Zurück', u ? (view.host?.undoFar ? 'Zurück zur vorigen Frage' : `Rückgängig: ${u}`) : 'Rückgängig', () => { if (view.host?.undoFar && ask !== 'undo') { setAsk('undo'); return say('Das führt zurück in die vorige Frage. Zum Bestätigen noch einmal tippen.'); } setAsk(''); void run({ k: 'h.undo' }).then(ok => { if (ok) say(`Rückgängig: ${u}`); }); }, !u || R.showPaused)}
    {B('q', 'skip', 'Frage', 'Frage überspringen', () => sure('q', { k: 'h.skipTask' }), !r)}
    {B('g', 'dice', 'Spiel', 'Nächstes Spiel', () => sure('g', { k: 'h.skipTile' }), !r)}
    {B('snd', R.sound ? 'vol' : 'mute', R.sound ? 'Ton an' : 'Ton aus', R.sound ? 'Ton ausschalten' : 'Ton einschalten', () => void run({ k: 'h.sound', on: !R.sound }))}</nav>;
}
/** Die PIN steht hinter dem #: Browser schicken diesen Teil nie über das Netz. */
function LinkSheet({ code, pin }: { code: string; pin: string }) {
  const nb = useBaseUrl(); if (!isLaptop()) return <div className="ask-b"><p className="ask-h">Diesen Code zeigt nur der Laptop an.</p></div>;
  return <div className="ask-b"><p className="h-warn">Nur für dich. Achte darauf, dass dieses Fenster gerade nicht auf dem Fernseher zu sehen ist.</p>
    {!nb.ready ? <p className="ask-h">Moment …</p> : !nb.base ? <p className="h-warn">Der Laptop ist mit keinem Netzwerk verbunden. Verbinde ihn zuerst mit dem WLAN.</p> : <div className="h-join"><QR text={`${nb.base}/host/${code}#pin=${pin}`} size={220} /><p>Mit deinem Handy scannen. Danach führst du die Show von dort. Dieses Fenster bleibt als Verwaltung offen, von hier öffnest du jederzeit den Fernseher.</p></div>}</div>;
}
/** Laptop, nachdem das Handy übernommen hat: Verbindungen sehen, Fernseheransicht öffnen, bei Bedarf wieder übernehmen. Keine PIN, keine Lösungen. */
function Desk({ view, online, take, onLeave }: { view: View; online: boolean; take: () => Promise<void>; onLeave: () => void }) {
  const d = view.desk!, on = view.players.filter(p => p.connected).length, n = view.players.length, off = view.players.filter(p => !p.connected).map(p => p.name), lap = isLaptop();
  const L = (i: string, t: string, ok: boolean, s: string) => <div className={ok ? 'ok' : 'no'}><Icon n={i} /><b>{t}</b><small>{s}</small></div>;
  return <div className="ph hs"><header className="p-top"><div className="h-act"><b>Raum {view.room.code}</b><small>Verwaltung am {lap ? 'Laptop' : 'Gerät'}</small></div></header>
    {!online && <p className="p-conn" role="status">Verbindung wird wiederhergestellt …</p>}
    <div className="ask"><div className="ask-b"><h2 className="ask-q">{d.hosts ? 'Die Show läuft über das Showmaster-Handy' : 'Das Showmaster-Handy ist gerade getrennt'}</h2>
      <div className="h-links">{L('tv', 'Fernseher', d.tvs > 0, d.tvs ? 'verbunden' : 'fehlt')}{L('gear', 'Showmaster', d.hosts > 0, d.hosts ? 'verbunden' : 'getrennt')}{L('phone', 'Spieler', n > 0 && on === n, n ? `${on} von ${n}` : 'noch niemand')}</div>{off.length > 0 && <p className="ask-h">Getrennt: {off.join(', ')}</p>}
      {lap && <><a className="p-btn" href={`/tv/${view.room.code}`} target="_blank" rel="noreferrer"><Icon n="tv" /> Fernseheransicht öffnen</a><p className="ask-h">Zieh das neue Fenster auf den Fernseher und klick einmal auf „Starten“. Das geht auch mitten in der Show.</p><a className="p-btn sec" href="/tv" target="_blank" rel="noreferrer"><Icon n="gear" /> Bild einrichten</a></>}</div>
      <div className="ask-f"><Sure icon="gear" t="Hier wieder moderieren" sure="Das andere Gerät gibt dann ab. Sicher?" onYes={take} />{view.room.phase === 'ended' && <button className="p-btn sec" onClick={onLeave}>Neue Show vorbereiten</button>}</div></div></div>;
}
function TvSheet({ code, on }: { code: string; on: number }) {
  const nb = useBaseUrl(), url = `${isLaptop() ? location.origin : nb.base || location.origin}/tv/${code}`;
  if (!isLaptop()) return <div className="ask-b"><p className={on ? 'ask-h' : 'h-warn'}>{on ? 'Der Fernseher ist verbunden.' : 'Gerade ist kein Fernseher verbunden.'}</p><p className="ask-h">Klick im Showmaster-Fenster am Laptop auf <b>Fernseheransicht öffnen</b> und zieh das neue Fenster auf den Fernseher.</p><p className="ask-h">Oder öffne im Browser des Fernsehers: <b>{url.replace(/^https?:\/\//, '')}</b></p></div>;
  return <div className="ask-b"><ol className="h-ol"><li>Verbinde den Laptop per HDMI-Kabel mit dem Fernseher und wähle dort den richtigen Eingang.</li><li>Drück am Laptop <b>Windows + P</b> und wähle „Erweitern“.</li><li>Öffne am Laptop die Fernseheransicht und zieh das Fenster auf den Fernseher.</li><li>Klick einmal auf „Starten“. Damit gehen Vollbild und Ton an.</li></ol><a className="p-btn" href={url} target="_blank" rel="noreferrer"><Icon n="tv" /> Fernseheransicht öffnen</a><p className="ask-h">Oder diese Adresse eintippen: <b>{url.replace(/^https?:\/\//, '')}</b></p><a className="p-btn sec" href={`${nb.base || location.origin}/tv`} target="_blank" rel="noreferrer"><Icon n="gear" /> Bild einrichten</a></div>;
}
function WallHost({ c }: { c: Ctx }) {
  const { view, run, busy } = c, w = view.wall!, who = view.players.find(p => p.id === w.pickerId), [chg, setChg] = useState(false);
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">{who ? `${who.name} wählt` : 'Wähle das nächste Spiel'}</h2><p className="ask-h">Du kannst auch selbst ein Spiel antippen.</p>
    <div className="p-wall">{w.tiles.map(t => <button type="button" key={t.id} disabled={busy || t.status !== 'open' || !!t.blocked} onClick={() => run({ k: 'h.pick', tileId: t.id })}><Icon n={t.status === 'played' ? 'check' : t.mode ?? 'quest'} /><span><b>{t.title}</b><small>{t.status === 'played' ? 'schon gespielt' : t.mode ? nameOf(t.mode) : t.topic}</small></span></button>)}</div>
    {chg && <><p className="ask-h">Wer soll wählen?</p><Faces ps={view.players} sel={w.pickerId ? [w.pickerId] : []} onPick={pid => { void run({ k: 'h.setPicker', pid }); setChg(false); }} /></>}</div>
    <Foot c={c}><div className="h-row"><button type="button" className="h-sm" onClick={() => setChg(!chg)}><Icon n="users" /><span>Anderer wählt</span></button><button type="button" className="h-sm" onClick={() => run({ k: 'h.scoreboard', show: true })}><Icon n="list" /><span>Zwischenstand</span></button></div></Foot></div>;
}

/** Standbild für die Vorschau in der Vorbereitung. */
export const HostStill = ({ view }: { view: View }) => <div className="ph hs">{view.round && <Round c={{ view, run: async () => true, busy: false, serverNow: () => view.now }} r={view.round} />}</div>;
// ---- Runde
function Round({ c, r }: { c: Ctx; r: RoundView }) {
  const { view, run } = c, d = r.data ?? {}, st = r.stage, b = r.buzzer, last = r.taskIndex + 1 >= r.taskCount, open = (d.groups ?? []).filter((g: any) => g.state === 'unknown').length;
  if (st === 'intro') return <Intro c={c} r={r} />;
  if (st === 'reveal') return <Results key={r.rid} c={c} r={r} last={last} />;
  const timed = ['view', 'open', 'bet'].includes(st), frozen = r.pausedLeft !== null, hilo = r.mode === 'hilo', lineup = r.mode === 'lineup', multi = ['estimate', 'bluff', 'impostor', 'duel', 'arena', 'hilo', 'lineup'].includes(r.mode) && st === 'open' || ['duel', 'arena', 'hilo', 'lineup'].includes(r.mode) && st === 'bet' || r.mode === 'rank' && d.variant !== 'sort' || st === 'view';
  const main: Step = st === 'look' ? { t: d.canBet ? 'Wettphase starten' : 'Weiter zur Auflösung', a: { k: 'h.lock' } } : st === 'review' || st === 'locked' ? { t: r.mode === 'unique' ? 'Bestätigen und auflösen' : 'Auflösen', s: open ? `Noch ${open} ${open === 1 ? 'Antwort' : 'Antworten'} prüfen` : undefined, off: open > 0, a: { k: 'h.reveal' } } : multi ? { t: st === 'view' ? 'Bild jetzt verändern' : lineup && st === 'open' ? 'Zug beenden und werten' : lineup ? 'Nächster ist dran' : 'Zeit beenden und weiter', a: { k: 'h.lock' } } : ['unique', 'link', 'estimate', 'bluff', 'impostor'].includes(r.mode) && !b?.on ? { t: r.mode === 'estimate' ? 'Wetten schließen' : 'Antworten schließen', a: { k: 'h.lock' } } : { t: 'Auflösen', a: { k: 'h.reveal' } };
  const q = d.prompt ?? d.question?.q ?? '', say = d.question?.q ?? (hilo && d.variant === 'compare' && d.right ? `${d.right?.name}: ${d.highLabel} oder ${d.lowLabel}?` : r.mode === 'twist' ? `„${d.twisted}“` : q), sol = Array.isArray(d.solution) ? d.solution.join('\n') : d.solution;
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">{say}</h2>{sol && <Secret k={r.rid + (d.q ?? '') + (d.k ?? '')} text={sol} also={d.also} />}
    {b?.on ? <Buzz c={c} r={r} /> : st === 'review' || (st === 'locked' && d.groups) ? <Review view={view} round={r} run={run} /> : lineup ? <Turn c={c} r={r} /> : st === 'look' ? <><p className="ask-h">{d.canBet ? 'Alle sehen jetzt die Schätzungen. Lest sie in Ruhe, dann startest du die Wettphase.' : 'Niemand hat Punkte zum Wetten. Deshalb geht es direkt zur Auflösung.'}</p><Guesses view={view} d={d} /></> : hilo && st === 'locked' ? <p className="h-cnt">Alle Karten sind gespielt.</p> : <Progress c={c} r={r} />}
    {timed && !b?.active && <div className="h-row"><button type="button" className="h-sm" onClick={() => run({ k: 'h.pause', paused: !frozen })}><Icon n={frozen ? 'play' : 'pause'} /><span>{frozen ? 'Uhr weiter' : 'Uhr anhalten'}</span></button><button type="button" className="h-sm" onClick={() => run({ k: 'h.addTime', seconds: 15 })}><Icon n="plus" /><span>15 Sekunden</span></button></div>}</div>
    <Foot c={c} main={b?.active ? undefined : main} /></div>;
}
/** AUS DER REIHE: wer ist dran, wie viele Leben, und die Eingriffe des Showmasters. */
function Turn({ c, r }: { c: Ctx; r: RoundView }) {
  const { view, run, busy } = c, d = r.data, res = d.res, nm = (i: number) => (d.line.find((x: any) => x.i === i) ?? d.pool.find((x: any) => x.i === i))?.name ?? '';
  if (r.stage === 'locked') return <p className="h-cnt">Die Runde ist entschieden.</p>;
  return <>{r.stage === 'open' ? <p className="h-cnt"><b>{nameOfPid(view.players, d.turn)}</b> {d.pick === null ? 'sucht eine Karte aus' : `ordnet „${nm(d.pick)}“ ein`}</p> : res && <p className="h-cnt"><b>{nameOfPid(view.players, res.pid)}</b>: {res.ok ? 'richtig' : res.late ? 'zu spät' : 'falsch'}{res.card !== null && ` (${nm(res.card)})`}</p>}
    <div className="h-list">{d.order.map((id: string) => { const p = view.players.find(x => x.id === id), l = d.lives[id] ?? 0; return p && <div key={id} className={id === d.turn ? 'ok' : ''}><Avatar a={p.avatar} size={38} /><span>{p.name}{!p.connected && <small className="bad">getrennt</small>}</span><em>{l ? `${l} ${l === 1 ? 'Leben' : 'Leben'}` : 'raus'}</em></div>; })}</div>
    <div className="h-row">{r.stage === 'open' ? <button type="button" className="h-sm" disabled={busy} onClick={() => run({ k: 'h.turn', op: 'skip' })}><Icon n="skip" /><span>Zug überspringen, kein Leben weg</span></button> : res && res.card !== null && <button type="button" className="h-sm" disabled={busy} onClick={() => run({ k: 'h.turn', op: res.ok ? 'no' : 'ok' })}><Icon n={res.ok ? 'x' : 'check'} /><span>{res.ok ? 'War doch falsch' : 'War doch richtig'}</span></button>}</div></>;
}
function Secret({ k, text, also }: { k: string; text: string; also?: string[] }) { const [on, setOn] = useState(true); useEffect(() => setOn(true), [k]); return <button type="button" className="h-sol" onClick={() => setOn(!on)} aria-label={on ? 'Lösung verdecken' : 'Lösung zeigen'}><small><Icon n="lock" /> Nur für dich</small><b className={text.length > 70 ? 'long' : ''}>{on ? text : 'verdeckt'}</b>{on && !!also?.length && <small>Zählt auch: {also.join(', ')}</small>}</button>; }

function Intro({ c, r }: { c: Ctx; r: RoundView }) {
  const { view, run } = c, d = r.data, can = BUZZER_MODES.includes(r.mode), o: BuzzerOpts = r.buzzer?.opts ?? { ...DEFAULT_BUZZER, on: false }, set = (x: Partial<BuzzerOpts>) => run({ k: 'h.buzzer', opts: { ...o, ...x } });
  if (r.card) return <div className="ask"><div className="ask-b"><h2 className="ask-q">Jetzt kommt das Finale: {gameName(r)}</h2><p className="ask-h">Der Fernseher zeigt „Das Finale“. Erst wenn du weitergehst, kommt die Spielerklärung.</p></div><Foot c={c} main={{ t: 'Weiter zur Spielerklärung', a: { k: 'h.begin', card: true } }} /></div>;
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">{d?.wait ? 'Die Karten werden noch geladen' : r.quick ? (r.practice ? 'Noch eine Probe' : 'Gleich kommt die nächste Frage') : 'Erklär kurz das Spiel'}</h2>{d?.wait && <p className="ask-h">Noch nicht bereit: {d.wait.map((x: string) => nameOfPid(view.players, x)).join(', ')}. Es geht von selbst los, oder du startest sofort.</p>}{!r.quick && <ul className="h-rules">{rulesOf(r).map((x, i) => <li key={i}>{x}</li>)}</ul>}
    {can && <div className="h-box"><Seg label="So wird geantwortet" v={o.on ? 1 : 0} set={v => void set({ on: v === 1 })} o={[{ id: 0, t: 'Alle tippen' }, { id: 1, t: 'Buzzer' }]} />{o.on && <><Seg label="Nach einer falschen Antwort" v={o.wrong} set={v => void set({ wrong: v })} o={[{ id: 'open', t: 'Neu buzzern' }, { id: 'next', t: 'Nächster dran' }, { id: 'end', t: 'Auflösen' }]} /><Seg label="Punktabzug bei falsch" v={o.minus} set={v => void set({ minus: v })} o={[...new Set([0, 50, 100, o.minus])].sort((a, b) => a - b).map(n => ({ id: n, t: n ? `−${n}` : 'Keiner' }))} /></>}</div>}
    {r.assign && <Assign key={r.rid} c={c} a={r.assign} />}</div>
    <Foot c={c} main={{ t: d?.wait ? 'Trotzdem starten' : r.practice ? 'Proberunde starten' : `Frage ${r.scoredIndex} starten`, a: { k: 'h.begin' } }}>{r.practice && <button type="button" className="p-btn sec" disabled={c.busy} onClick={() => run({ k: 'h.skipPractice' })}>Ohne Probe weiter</button>}</Foot></div>;
}
const ROLE: Record<string, string> = { duel: 'Diese zwei treten an', defuser: 'Gibt den Code ein', impostor: 'Hochstapler (geheim)' };
function Assign({ c, a }: { c: Ctx; a: NonNullable<RoundView['assign']> }) {
  const need = Math.min(a.need, c.view.players.length), [sel, setSel] = useState(a.pids);
  const pick = (id: string) => { const n = sel.includes(id) ? sel.filter(x => x !== id) : sel.length >= need ? [...sel.slice(1), id] : [...sel, id]; setSel(n); if (n.length === need) void c.run({ k: 'h.assign', pids: n }); };
  return <div className="h-box"><b>{ROLE[a.kind] ?? 'Rollen'}</b><Faces ps={c.view.players} sel={sel} onPick={pick} />{sel.length < need && <p className="p-err">Wähle noch {need - sel.length}.</p>}</div>;
}
function Faces({ ps, sel, onPick, off = [] }: { ps: PlayerPublic[]; sel: string[]; onPick: (id: string) => void; off?: string[] }) {
  return <div className="h-faces">{ps.map(p => <button type="button" key={p.id} aria-pressed={sel.includes(p.id)} disabled={off.includes(p.id)} onClick={() => onPick(p.id)}><Avatar a={p.avatar} size={44} /><span>{p.name}</span></button>)}</div>;
}
/** Setz auf mich: alle Schätzungen, von klein nach groß. */
function Guesses({ view, d }: { view: View; d: any }) { return <div className="h-list">{(d.guesses ?? []).slice().sort((a: any, b: any) => a.value - b.value).map((g: any) => { const p = view.players.find(x => x.id === g.pid); return p && <div key={g.pid}><Avatar a={p.avatar} size={38} /><span>{p.name}</span><em>{de(g.value)}</em></div>; })}</div>; }
function Progress({ c, r }: { c: Ctx; r: RoundView }) {
  const ps = c.view.players, n = ps.filter(p => p.answered).length, live = new Map<string, any>((r.data.live ?? []).map((l: any) => [l.pid, l]));
  return <><p className="h-cnt"><b>{n}</b> von {ps.length} haben abgegeben</p><div className="h-list">{ps.map(p => { const l = live.get(p.id); return <div key={p.id} className={p.answered ? 'ok' : ''}><Avatar a={p.avatar} size={38} /><span>{p.name}{!p.connected && <small className="bad">getrennt</small>}</span>{l ? <em className={l.state ?? ''}>{l.answer ?? l.lie}</em> : p.answered && <Icon n="check" />}</div>; })}</div></>;
}
function Buzz({ c, r }: { c: Ctx; r: RoundView }) {
  const { view, run, busy, serverNow } = c, b = r.buzzer!, a = view.players.find(p => p.id === b.active), [give, setGive] = useState(false); useTick(250); useEffect(() => setGive(false), [b.active, b.gen]);
  if (r.stage === 'locked') return <p className="h-cnt">Die Zeit ist um.</p>;
  if (a) { const s = b.answerUntil ? Math.max(0, Math.ceil((b.answerUntil - serverNow()) / 1000)) : null;
    return <div className="h-buzz"><div className="h-who"><Avatar a={a.avatar} size={84} /><div><b>{a.name}</b><small>{b.worth} Punkte{s !== null ? s > 0 ? ` · noch ${s} s` : ' · Zeit ist um' : ''}</small></div></div>
      {a.bot && <p className="ask-h">Virtueller Spieler: Werte einfach nach Belieben.</p>}
      {b.close && <p className="ask-h">{b.close.lot ? `Gleichstand mit ${b.close.order.slice(1).map(x => nameOfPid(view.players, x.pid)).join(', ')}. Das Los hat entschieden.` : `Knapp: ${b.close.order.slice(1).map(x => `${nameOfPid(view.players, x.pid)} ${x.d} ms später`).join(', ')}`}</p>}
      <div className="h-judge"><button type="button" className="no" disabled={busy} onClick={() => run({ k: 'h.judge', ok: false })}><Icon n="x" />Falsch</button><button type="button" className="yes" disabled={busy} onClick={() => run({ k: 'h.judge', ok: true })}><Icon n="check" />Richtig</button></div>
      <div className="h-row"><button type="button" className="h-sm" onClick={() => setGive(!give)}><Icon n="users" /><span>Anderer war’s</span></button><button type="button" className="h-sm" onClick={() => run({ k: 'h.buzz', op: 'open' })}><Icon n="bolt" /><span>Noch einmal buzzern</span></button></div>{give && <Faces ps={view.players} sel={[a.id]} onPick={pid => run({ k: 'h.buzz', op: 'give', pid })} />}</div>; }
  return <><div className={`h-open ${b.open ? 'on' : ''}`}><Icon n={b.open ? 'bolt' : 'lock'} /><b>{b.open ? 'Buzzer sind frei' : 'Buzzer sind gesperrt'}</b>{b.worth > 0 && <small>{b.worth} Punkte</small>}</div>{b.tried.length > 0 && <p className="ask-h">Schon falsch: {b.tried.map(x => nameOfPid(view.players, x)).join(', ')}</p>}
    <div className="h-row"><button type="button" className="h-sm" onClick={() => run({ k: 'h.buzz', op: b.open ? 'lock' : 'open' })}><Icon n={b.open ? 'lock' : 'bolt'} /><span>{b.open ? 'Buzzer sperren' : 'Buzzer freigeben'}</span></button><button type="button" className="h-sm" onClick={() => setGive(!give)}><Icon n="users" /><span>Jemanden drannehmen</span></button></div>{give && <Faces ps={view.players} sel={[]} onPick={pid => run({ k: 'h.buzz', op: 'give', pid })} />}</>;
}
function Results({ c, r, last }: { c: Ctx; r: RoundView; last: boolean }) {
  const { view, run } = c, [ed, setEd] = useState<string | null>(null), cur = (pid: string) => r.results?.[pid] ?? 0, steps = [...new Set([-100, -50, 0, 50, 100, 200, r.points, ...Object.values(r.results ?? {})])].sort((a, b) => a - b);
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">{r.practice ? 'Probe geschafft' : 'Ergebnis'}</h2><p className="ask-h">{r.practice ? 'Diese Punkte zählen nicht.' : 'Stimmt etwas nicht? Tippe auf den Spieler.'}</p>
    {r.show && r.show.n < r.show.of && <div className="h-row">{r.mode !== 'geo' && r.mode !== 'estimate' && <button type="button" className="h-sm" disabled={c.busy} onClick={() => run({ k: 'h.more', n: r.show!.n })}><Icon n="plus" /><span>{r.mode === 'link' ? `Hinweis ${r.show.n + 1} zeigen` : 'Nächste Bildstufe'}</span></button>}<button type="button" className="h-sm" disabled={c.busy} onClick={() => run({ k: 'h.more', n: r.show!.n, all: true })}><Icon n="skip" /><span>{r.mode === 'estimate' ? 'Alles sofort zeigen' : r.mode === 'geo' ? 'Animation überspringen' : r.mode === 'link' ? 'Alle Hinweise zeigen' : 'Originalbild zeigen'}</span></button></div>}
    <div className="h-list">{view.players.map(p => <div key={p.id} className="wrap"><button type="button" disabled={r.practice} aria-expanded={ed === p.id} onClick={() => setEd(ed === p.id ? null : p.id)}><Avatar a={p.avatar} size={42} /><span>{p.name}</span><b className={cur(p.id) > 0 ? 'pos' : cur(p.id) < 0 ? 'neg' : ''}>{signed(cur(p.id))}</b></button>
      {ed === p.id && <div className="h-pts">{steps.map(n => <button type="button" key={n} aria-pressed={cur(p.id) === n} onClick={async () => { if (await run({ k: 'h.mark', pid: p.id, points: n })) setEd(null); }}>{n ? signed(n) : 'Keine'}</button>)}</div>}</div>)}</div></div>
    <Foot c={c} main={r.mode === 'estimate' && r.show && r.show.n < r.show.of ? { t: 'Nächster Schritt', s: ['Jetzt: die Schätzungen', 'Jetzt: die beste Schätzung', 'Jetzt: die Schätzpunkte'][r.show.n] ?? (r.show.n < r.show.of - 1 ? `Jetzt: Wette ${r.show.n - 2} von ${r.show.of - 4}` : 'Jetzt: die neuen Stände'), a: { k: 'h.more', n: r.show.n } } : { t: last ? 'Runde abschließen' : r.practice ? 'Jetzt zählt es' : 'Nächste Frage', s: last ? view.host?.planNext : undefined, a: { k: 'h.next' } }} /></div>;
}

// ---- Spieler, Punkte, Geräte
function People({ c, onPick, noScore }: { c: Ctx; onPick: (pid: string) => void; noScore?: boolean }) {
  const { view } = c, ps = noScore ? view.players : view.players.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return <div className="h-list">{ps.map(p => { const t = view.room.teams?.find(x => x.id === p.teamId); return <div key={p.id} className="wrap"><button type="button" onClick={() => onPick(p.id)}><Avatar a={p.avatar} size={42} /><span>{p.name}{t && <small style={{ color: TEAM_COLORS[t.color] }}>{t.name}</small>}{!p.connected && <small className="bad">{p.seatReleased ? 'Platz ist frei' : 'getrennt'}</small>}</span>{!noScore && <b>{de(p.score ?? 0)}</b>}<Icon n="chev" /></button></div>; })}</div>;
}
function PlayerSheet({ c, pid, back }: { c: Ctx; pid: string; back: () => void }) {
  const { view, run, busy } = c, p = view.players.find(x => x.id === pid), [d, setD] = useState(0), [txt, setTxt] = useState(''), teams = view.room.teams; if (!p) return <div className="ask-b"><button className="p-btn sec" onClick={back}>Zurück</button></div>;
  const lobby = view.room.phase === 'lobby', put = (n: number) => { const v = Math.max(-5000, Math.min(5000, n)); setD(v); setTxt(v ? String(v) : ''); };
  return <><div className="ask-b"><div className="h-who"><Avatar a={p.avatar} size={72} /><div><b>{p.name}</b><small>{p.connected ? 'verbunden' : 'getrennt'}</small></div></div>
    {!lobby && <div className="h-box"><b>Punkte ändern</b><div className="h-prev"><span>{de(p.score ?? 0)}</span><i>→</i><b className={d > 0 ? 'pos' : d < 0 ? 'neg' : ''}>{de((p.score ?? 0) + d)}</b></div><div className="h-pts">{[-100, -50, 50, 100].map(n => <button type="button" key={n} onClick={() => put(d + n)}>{signed(n)}</button>)}</div><input className="p-in" inputMode="text" placeholder="Eigene Zahl, z. B. -30" aria-label="Eigene Zahl" value={txt} onChange={e => { const v = e.target.value.replace('−', '-'); setTxt(v); const n = Math.trunc(Number(v)); setD(Number.isFinite(n) ? n : 0); }} /></div>}
    {teams && <Seg label="Team" v={p.teamId ?? ''} set={(id: string) => run({ k: 'h.setTeam', pid, teamId: id })} o={teams.map(t => ({ id: t.id, t: t.name }))} />}
    <div className="h-box"><b>Handy wechseln</b><p className="ask-h">Auf dem neuen Handy den QR-Code scannen, „Ich war schon dabei“ wählen und diesen Code eingeben:</p><b className="h-code">{view.host?.recoveries[pid]}</b><Sure t="Altes Handy abmelden" sure="Wirklich abmelden?" onYes={() => run({ k: 'h.release', pid })} /></div>
    {lobby && <Sure t="Aus dem Raum entfernen" sure={`${p.name} wirklich entfernen?`} onYes={async () => { if (await run({ k: 'h.remove', pid })) back(); }} />}</div>
    <div className="ask-f">{!lobby && <button type="button" className="p-btn" disabled={busy || !d} onClick={async () => { if (await run({ k: 'h.adjust', pid, delta: d, note: '' })) { put(0); back(); } }}>{d ? `${signed(d)} Punkte buchen` : 'Punkte buchen'}</button>}<button type="button" className="p-btn sec" onClick={back}>Alle Spieler</button></div></>;
}
/** Zweimal tippen statt Rückfragefenster. */
function Sure({ t, sure, onYes, icon }: { t: string; sure: string; onYes: () => unknown; icon?: string }) {
  const [on, setOn] = useState(false); useEffect(() => { if (!on) return; const x = setTimeout(() => setOn(false), 4000); return () => clearTimeout(x); }, [on]);
  return <button type="button" className={`h-item ${on ? 'sure' : ''}`} onClick={() => { if (on) { setOn(false); void onYes(); } else setOn(true); }}>{icon && <Icon n={icon} />}<span>{on ? sure : t}</span></button>;
}
function More({ c, close, open, onLeave }: { c: Ctx; close: () => void; open: (s: Sheet) => void; onLeave: () => void }) {
  const { view, run } = c, R = view.room, r = R.phase === 'round' ? view.round : null, go = async (a: Action) => { if (await run(a)) close(); }, It = ({ i, t, on }: { i: string; t: string; on: () => void }) => <button type="button" className="h-item" onClick={on}><Icon n={i} /><span>{t}</span></button>;
  return <div className="ask-b"><Links c={c} />
    {r && !r.rules && <It i="help" t="Spielregeln auf dem Fernseher zeigen" on={() => void go({ k: 'h.rules', show: true })} />}
    {r && <><It i="undo" t="Frage neu starten" on={() => void go({ k: 'h.restartTask' })} />{R.format === 'wall' || R.flow !== 'show' ? r.kind === 'tile' && <It i="wall" t="Zurück zur Spielwand" on={() => void go({ k: 'h.backToWall' })} /> : null}</>}
    <Check on={!!R.auto?.on} set={on => void run({ k: 'h.auto', on })} t="Nach der Auflösung automatisch weiter" />{R.phase === 'lobby' && <Check on={R.sound} set={on => void run({ k: 'h.sound', on })} t="Ton" />}<Check on={!!R.music?.on} set={on => void run({ k: 'h.music', on })} t="Hintergrundmusik" />
    {R.music?.on && <label className="h-f"><span>Lautstärke der Musik</span><input type="range" min={0} max={100} step={5} value={R.music.vol} onChange={e => void run({ k: 'h.music', vol: Number(e.target.value) })} /></label>}
    <Check on={!R.reduced} set={on => void run({ k: 'h.reduced', on: !on })} t="Animationen" /><Check on={!!R.liveRank} set={on => void run({ k: 'h.liveRank', on })} t="Punkte unten am Fernseher" />
    {R.format === 'wall' && <Seg label="Wer darf wählen?" v={view.host?.pickRule ?? 'turns'} set={(rule: any) => void run({ k: 'h.pickRule', rule })} o={PICK_RULES} />}
    <It i="vol" t="Testton abspielen" on={() => void run({ k: 'h.soundTest' })} /><It i="tv" t="Fernseher verbinden" on={() => open({ k: 'tv' })} />
    {R.agenda && <details className="h-det"><summary>Ablauf</summary><ol className="h-ag">{R.agenda.map((a, i) => <li key={i} className={a.state}><Icon n={a.state === 'done' ? 'check' : a.k === 'board' ? 'list' : a.mode ?? 'quest'} />{a.k === 'board' ? R.boardName ?? 'Zwischenstand' : a.title}</li>)}</ol></details>}
    {isLaptop() && R.phase !== 'ended' && <It i="phone" t="Showmaster-Handy verbinden" on={() => open({ k: 'link' })} />}
    <details className="h-det"><summary>Showmaster-Gerät wechseln</summary><p className="ask-h">Auf dem neuen Gerät /host öffnen und „Laufende Show übernehmen“ wählen.</p><p className="h-prev"><span>Raum {R.code}</span><b>PIN {view.host?.pin}</b></p></details>
    <details className="h-det"><summary>Protokoll</summary><ul className="h-log">{view.host?.log.slice().reverse().map((l, i) => <li key={i}><time>{new Date(l.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</time> {l.text}</li>)}</ul></details>
    {R.phase !== 'ended' && <Sure icon="x" t="Show beenden" sure="Show wirklich beenden?" onYes={() => go({ k: 'h.end' })} />}<Sure icon="back" t="Dieses Gerät abmelden" sure="Wirklich abmelden?" onYes={onLeave} /></div>;
}
