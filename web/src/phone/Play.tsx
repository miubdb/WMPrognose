// Handy der Mitspieler: beitreten, Figur wählen, spielen. Zeigt immer nur, was gerade zu tun ist.
import { notYet } from '../tv/marks';
import { useEffect, useState } from 'react';
import type { Avatar as AvatarT, View } from '../../../shared/types';
import { api, store, useGame, useWakeLock, type ConnState } from '../net';
import { accent, Avatar, DEFAULT_AVATAR, randomAvatar } from '../ui/Avatar';
import { Brand } from '../ui/Brand';
import { Icon } from '../ui/Icon';
import { remaining, useTick } from '../ui/widgets';
import { nameOf } from '../tv/meta';
import { TEAM_COLORS } from '../tv/Pods';
import { AvatarEditor } from './AvatarEditor';
import { PhoneRound } from './Modes';
import { Wait, type Act } from './parts';
import './phone.css';

interface Stored { playerId: string; token: string; recovery: string }
interface Info { phase: string; joinOpen: boolean; seats: { id: string; name: string; avatar: AvatarT }[]; taken?: number[] }
const keyOf = (code: string) => `outplay.player.${code}`;
const JOIN_ERR: Record<string, string> = { lobby_closed: 'Es sind gerade keine neuen Spieler möglich.', name_taken: 'Diesen Namen gibt es schon.', name_required: 'Wie heißt du?', room_full: 'Alle Plätze sind belegt.', unknown_room: 'Diesen Raum gibt es nicht.', unknown_code: 'Dieser Code stimmt nicht.', network: 'Keine Verbindung. Bist du im richtigen WLAN?', seat_not_released: 'Dieser Platz ist nicht freigegeben.', invalid_photo: 'Das Bild ließ sich nicht speichern.' };

/** Sichtbare Höhe ohne Tastatur (iPhone meldet sie nur hierüber). */
/**
 * Höhe der Ansicht: im Normalfall rechnet der Browser selbst (100dvh, folgt der Adressleiste). Nur solange wirklich eine Tastatur offen ist, gilt die gemessene Resthöhe.
 * Ein fest gemerkter Messwert bleibt auf manchen iPhones nach dem Schließen der Tastatur zu klein stehen; dann müsste man scrollen, obwohl Platz frei ist.
 */
function useViewport() {
  useEffect(() => {
    const v = window.visualViewport, r = document.documentElement; if (!v) return; const ts: number[] = [];
    const typing = () => { const a = document.activeElement as HTMLInputElement | null; return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'file', 'button'].includes(a.type))); };
    const f = () => {
      const h = v.height * v.scale, kb = typing() && window.innerHeight - h > 120;                // mit scale: Vergrößern mit zwei Fingern ist keine Tastatur
      if (kb) r.style.setProperty('--vh', `${Math.round(h)}px`); else r.style.removeProperty('--vh');
      r.classList.toggle('kb', kb || (typing() && window.innerHeight < 420)); if (v.scale < 1.05 && (window.scrollY > 0 || (kb && v.offsetTop > 0))) window.scrollTo(0, 0);
    };
    const later = () => { f(); for (const t of [60, 300, 700]) ts.push(window.setTimeout(f, t)); }; f();
    v.addEventListener('resize', f); v.addEventListener('scroll', f); const ev = ['focusin', 'focusout', 'orientationchange', 'pageshow', 'visibilitychange']; for (const e of ev) { window.addEventListener(e, later); document.addEventListener(e, later); }
    return () => { ts.forEach(clearTimeout); v.removeEventListener('resize', f); v.removeEventListener('scroll', f); for (const e of ev) { window.removeEventListener(e, later); document.removeEventListener(e, later); } r.style.removeProperty('--vh'); r.classList.remove('kb'); };
  }, []);
}
export function Play({ code }: { code: string }) {
  useViewport(); const [me, setMe] = useState<Stored | null>(() => store.get<Stored>(keyOf(code)));
  const save = (s: Stored) => { store.set(keyOf(code), s); setMe(s); };
  return me ? <Game key={me.token} code={code} me={me} onLost={() => { store.del(keyOf(code)); setMe(null); }} /> : <Join code={code} onIn={save} />;
}
const Logo = () => <div className="p-logo"><Brand /></div>;

function Join({ code, onIn }: { code: string; onIn: (s: Stored) => void }) {
  const [info, setInfo] = useState<Info | 'none' | 'net' | null>(null), [back, setBack] = useState(false);
  useEffect(() => { let dead = false; const load = () => api(`/api/rooms/${code}`).then(r => { if (!dead) setInfo(r.ok ? r.data : r.status ? 'none' : 'net'); }); load(); const t = setInterval(load, 4000); return () => { dead = true; clearInterval(t); }; }, [code]);
  if (info === null || info === 'net') return <div className="ph"><Wait t={info ? 'Keine Verbindung' : 'Verbinde …'} s={info ? 'Bist du im selben WLAN wie der Fernseher?' : undefined} icon="wifi" /></div>;
  if (info === 'none') return <div className="ph"><Wait t={`Raum ${code} gibt es nicht`} s="Scanne den QR-Code auf dem Fernseher noch einmal." icon="quest" /><div className="ask-f"><a className="p-btn" href="/">Code eingeben</a></div></div>;
  const open = info.joinOpen && info.phase === 'lobby';
  return back || !open ? <Back code={code} info={info} open={open} onIn={onIn} onNew={() => setBack(false)} /> : <Fresh code={code} info={info} onIn={onIn} onBack={() => setBack(true)} />;
}
async function savePhoto(code: string, token: string, photo: string | null) { return api(`/api/rooms/${code}/photo`, { token, photo }); }
function Fresh({ code, info, onIn, onBack }: { code: string; info: Info; onIn: (s: Stored) => void; onBack: () => void }) {
  const taken = info.taken ?? [], [name, setName] = useState(''), [av, setAv] = useState<AvatarT>(() => { const a = randomAvatar(), free = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => !taken.includes(i)); return taken.includes(a.bg) && free.length ? { ...a, bg: free[Math.floor(Math.random() * free.length)] } : a; }), [photo, setPhoto] = useState<string | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => { if (!name.trim()) return setErr(JOIN_ERR.name_required); setBusy(true); setErr(''); const r = await api(`/api/rooms/${code}/join`, { name, avatar: av }); if (r.ok && photo) await savePhoto(code, r.data.token, photo); setBusy(false); if (r.ok) onIn(r.data); else setErr(JOIN_ERR[r.data?.err] ?? 'Beitreten hat nicht geklappt.'); };
  return <div className="ph"><div className="ask"><div className="ask-b"><Logo /><input className="p-in" aria-label="Dein Name" value={name} maxLength={14} placeholder="Dein Name" autoComplete="off" enterKeyHint="done" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLElement).blur(); }} /><AvatarEditor value={av} onChange={setAv} photo={photo} onPhoto={setPhoto} taken={taken} /><button type="button" className="p-link" onClick={onBack}>Ich war schon dabei</button></div><div className="ask-f">{err && <p className="p-err" role="alert">{err}</p>}<button className="p-btn" disabled={busy} onClick={go}>{busy ? 'Moment …' : 'Mitspielen'}</button></div></div></div>;
}
function Back({ code, info, open, onIn, onNew }: { code: string; info: Info; open: boolean; onIn: (s: Stored) => void; onNew: () => void }) {
  const [rc, setRc] = useState(''), [err, setErr] = useState(''), go = async (path: string, body: object) => { setErr(''); const r = await api(`/api/rooms/${code}/${path}`, body); if (r.ok) onIn(r.data); else setErr(JOIN_ERR[r.data?.err] ?? 'Das hat nicht geklappt.'); };
  return <div className="ph"><div className="ask"><div className="ask-b"><Logo /><h2 className="ask-q">{open ? 'Willkommen zurück' : 'Die Show läuft schon'}</h2>
    {info.seats.length > 0 && <><p className="ask-h">Wer bist du?</p><div className="p-people">{info.seats.map(s => <button type="button" key={s.id} onClick={() => go('claim', { playerId: s.id })}><Avatar a={s.avatar} bust size="100%" /><span>{s.name}</span></button>)}</div></>}
    <p className="ask-h">Warst du schon dabei? Gib deinen Platz-Code ein. Du findest ihn auf deinem alten Handy im Menü. Der Showmaster kann ihn dir auch sagen.</p><input className="p-in codein" value={rc} maxLength={6} placeholder="ABC123" aria-label="Platz-Code" autoCapitalize="characters" autoComplete="off" onChange={e => setRc(e.target.value.toUpperCase())} />{open && <button type="button" className="p-link" onClick={onNew}>Neu mitspielen</button>}</div>
    <div className="ask-f">{err && <p className="p-err" role="alert">{err}</p>}<button className="p-btn" disabled={rc.length < 6} onClick={() => go('recover', { code: rc })}>Platz übernehmen</button></div></div></div>;
}

function Game({ code, me: st, onLost }: { code: string; me: Stored; onLost: () => void }) {
  const { view, conn, reason, act, serverNow, sync } = useGame('player', code, st.token), [menu, setMenu] = useState(false); useWakeLock(true);
  if (conn === 'denied' || conn === 'kicked' || (view && !view.players.some(p => p.id === st.playerId))) return <Lost conn={conn} reason={reason} onLost={onLost} />;
  if (!view) return <div className="ph"><Wait t="Verbinde …" icon="wifi" /></div>;
  const me = view.players.find(p => p.id === st.playerId)!, r = view.round, team = view.room.teams?.find(t => t.id === me.teamId), inRound = view.room.phase === 'round' && r, late = inRound && !r.practice && notYet(r).includes(st.playerId) ? r.results?.[st.playerId] ?? 0 : 0;      // Punkte erst, wenn der Fernseher den Tipp zeigt
  return <div className="ph" style={{ ['--me' as any]: accent(me.avatar) }}>
    <header className="p-top"><Avatar a={me.avatar} size={42} /><div><b>{me.name}</b>{team && <small style={{ color: TEAM_COLORS[team.color] }}>{team.name}</small>}</div><span className="sp" />{inRound && r.stage !== 'intro' && r.stage !== 'reveal' && !r.buzzer?.active ? <Clock round={r} serverNow={serverNow} /> : view.me?.score != null && view.room.phase !== 'lobby' && <b className="p-score">{(view.me.score - late).toLocaleString('de-DE')}</b>}<button type="button" className="p-ic" aria-label="Menü" onClick={() => setMenu(!menu)}><Icon n={menu ? 'x' : 'more'} /></button></header>
    {conn !== 'online' && <p className="p-conn" role="status">Verbindung wird wiederhergestellt …</p>}
    <main className="p-main">{menu ? <Menu view={view} rec={view.me?.recovery ?? st.recovery} /> : view.room.showPaused ? <Wait t="Pause" s="Gleich geht es weiter." icon="pause" /> : <Body view={view} act={act} serverNow={serverNow} sync={sync} code={code} st={st} />}</main></div>;
}
function Clock({ round, serverNow }: { round: NonNullable<View['round']>; serverNow: () => number }) { useTick(200); const s = remaining(round, serverNow); return s === null || !round.stageSeconds ? null : <b className={`p-time ${s <= 5 ? 'hot' : ''}`}>{s}</b>; }
function Menu({ view, rec }: { view: View; rec: string }) {
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">Handy wechseln</h2><p className="ask-h">Scanne mit dem neuen Handy den QR-Code, tippe auf „Ich war schon dabei“ und gib diesen Code ein:</p><div className="p-card code">{rec}</div><p className="ask-h">Raum {view.room.code}</p></div></div>;
}
function Lost({ conn, reason, onLost }: { conn: ConnState; reason: string; onLost: () => void }) {
  const moved = conn === 'kicked' && reason !== 'removed';
  return <div className="ph"><Wait icon={moved ? 'phone' : 'lock'} t={moved ? 'Du spielst jetzt auf einem anderen Handy' : reason === 'unknown_room' ? 'Dieser Raum ist geschlossen' : 'Dein Platz ist nicht mehr frei'} s={moved ? 'Hier kannst du die Seite schließen.' : 'Frag den Showmaster, wenn du weiterspielen willst.'} /><div className="ask-f"><button className="p-btn" onClick={() => location.reload()}>Noch einmal versuchen</button><button className="p-btn sec" onClick={onLost}>Neu beitreten</button></div></div>;
}
function Body({ view, act, serverNow, sync, code, st }: { view: View; act: Act; serverNow: () => number; sync: () => { now: number; u: number }; code: string; st: Stored }) {
  const ph = view.room.phase, me = view.players.find(p => p.id === st.playerId)!, score = view.me?.score, rank = view.me?.rank;
  if (ph === 'round' && view.round) return <PhoneRound view={view} round={view.round} act={act} serverNow={serverNow} sync={sync} room={code} pid={st.playerId} />;
  if (ph === 'lobby') return <Lobby view={view} act={act} me={me} st={st} code={code} />;
  if (ph === 'intro') return <Wait t="Los geht’s!" s="Schau auf den Fernseher." />;
  if (ph === 'wall') return <Pick view={view} act={act} />;
  const done = ph === 'ended' || (ph === 'ceremony' && view.ceremony!.step >= view.ceremony!.steps - 1), mine = view.ceremony?.standings.find(s => s.id === me.id);
  if (ph === 'ceremony' && !done) return <Wait t="Siegerehrung" s="Schau auf den Fernseher. Es wird spannend." icon="cup" />;
  const place = done ? mine?.place ?? rank : rank, pts = done ? mine?.score ?? score : score;
  return <div className="p-state"><div className="p-me"><Avatar a={me.avatar} bust size="100%" mood={done && place === 1 ? 'jubel' : 'wach'} /></div>{place != null ? <h2>{done && place === 1 ? 'Du hast gewonnen!' : `Platz ${place}`}</h2> : <h2>Zwischenstand</h2>}{pts != null && <div className="p-pts plain">{pts.toLocaleString('de-DE')}</div>}{done && <p>Danke fürs Mitspielen!</p>}</div>;
}
function Lobby({ view, act, me, st, code }: { view: View; act: Act; me: View['players'][number]; st: Stored; code: string }) {
  const [edit, setEdit] = useState(false), [name, setName] = useState(me.name), [av, setAv] = useState<AvatarT>(me.avatar ?? DEFAULT_AVATAR), [photo, setPhoto] = useState<string | null>(null), [msg, setMsg] = useState(''), team = view.room.teams?.find(t => t.id === me.teamId);
  const start = () => { setName(me.name); setAv({ ...me.avatar, photo: undefined }); setPhoto(me.avatar.photo ?? null); setMsg(''); setEdit(true); };
  const save = async () => { const r = await act({ k: 'setAvatar', name, avatar: { ...av, photo: undefined } }); if (!r.ok) return setMsg(r.err === 'name_taken' ? JOIN_ERR.name_taken : 'Speichern hat nicht geklappt.'); if (photo !== (me.avatar.photo ?? null)) { const q = await savePhoto(code, st.token, photo); if (!q.ok) return setMsg(JOIN_ERR.invalid_photo); } setEdit(false); };
  if (edit) return <div className="ask"><div className="ask-b"><input className="p-in" aria-label="Dein Name" value={name} maxLength={14} onChange={e => setName(e.target.value)} /><AvatarEditor value={av} onChange={setAv} photo={photo} onPhoto={setPhoto} taken={view.players.filter(p => p.id !== me.id).map(p => p.avatar.bg)} /></div><div className="ask-f">{msg && <p className="p-err" role="alert">{msg}</p>}<button className="p-btn" onClick={save}>Speichern</button><button className="p-btn sec" onClick={() => setEdit(false)}>Abbrechen</button></div></div>;
  return <><div className="p-state"><div className="p-me"><Avatar a={me.avatar} bust size="100%" mood="wach" /></div><h2>Du bist dabei!</h2>{team && <span className="p-probe" style={{ background: TEAM_COLORS[team.color] }}>{team.name}</span>}<p>{view.players.length === 1 ? 'Noch bist du allein hier.' : `${view.players.length} Spieler sind da.`} Gleich geht es los.</p></div><div className="ask-f"><button className="p-btn sec" onClick={start}>Figur ändern</button></div></>;
}
function Pick({ view, act }: { view: View; act: Act }) {
  const w = view.wall!, who = view.players.find(p => p.id === w.pickerId), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  if (!w.pickerMayPick) return <Wait t={who ? `${who.name} wählt` : 'Gleich geht es weiter'} s="Schau auf den Fernseher." icon="wand" />;
  return <div className="ask"><div className="ask-b"><h2 className="ask-q">Du wählst das nächste Spiel!</h2>{err && <p className="p-err">{err}</p>}<div className="p-wall">{w.tiles.map(t => <button type="button" key={t.id} disabled={t.status !== 'open' || !!busy || !!t.blocked} onClick={async () => { setBusy(t.id); setErr(''); const r = await act({ k: 'pick', tileId: t.id }); setBusy(''); if (!r.ok) setErr('Das Feld ist nicht mehr frei. Wähle ein anderes.'); }}><Icon n={t.status === 'played' ? 'check' : t.mode ?? 'quest'} /><span><b>{t.mode ? nameOf(t.mode) : t.title}</b><small>{t.mode ? t.title : t.topic}</small></span></button>)}</div></div></div>;
}
