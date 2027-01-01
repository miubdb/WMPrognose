// Handy-Ansichten je Spiel. Texte kurz halten: Hinweise, Lösungen und Erklärungen zeigt der Fernseher.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { View } from '../../../shared/types';
import { Avatar, HostFace } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { MapView, retryMap, type LL, type MapState } from '../ui/MapView';
import { SceneView } from '../ui/SceneView';
import { notYet } from '../tv/marks';
import { gameName, rulesOf } from '../tv/meta';
import { BuzzerPad } from './Buzzer';
import { Ask, Choice, Go, Late, nameOfPid, Sent, TextAnswer, useDraft, useSender, Wait, type MP, type PP } from './parts';
export { errText } from './parts';

const de = (n: number) => n.toLocaleString('de-DE');
/** „1.250,5“ und „1250.5“ verstehen. */
const num = (s: string) => { const t = s.trim().replace(/\s/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t); };

export function PhoneRound(p0: PP) {
  const { round, act } = p0, d = round.data ?? {}, key = `${round.rid}.${round.stage}`;
  // Jede Eingabe trägt Frage und Phase, zu der sie gehört. Der Server nimmt sie sonst nicht an.
  const p: PP = { ...p0, act: a => act(a.k === 'submit' || a.k === 'hint' ? { ...a, rid: round.rid, st: round.stage } : a) };
  useEffect(() => () => { (document.activeElement as HTMLElement | null)?.blur?.(); }, [key]);        // Tastatur der vorigen Frage schließen
  if (round.mode === 'geo' && !round.buzzer?.on) return <Geo key={`geo.${d.map}`} {...p} d={d} />;
  if (round.stage === 'intro') return <Intro round={round} />;
  if (round.stage === 'reveal') return <Reveal {...p} />;
  if (round.buzzer?.on) return <BuzzerPad key={key} {...p} />;
  const C = MODES[round.mode] as (x: MP) => any; return <C key={key} {...p} d={d} />;
}
function Intro({ round, wait }: { round: PP['round']; wait?: boolean }) {
  if (round.card) return <div className="p-state intro"><span className="p-ring big"><Icon n="cup" /></span><h2>Das Finale</h2><p>{gameName(round)}</p></div>;
  return <div className="p-state intro"><span className="p-ring big"><Icon n={round.mode} /></span><h2>{round.quick ? (round.practice ? 'Noch eine Probe' : 'Gleich geht’s los') : gameName(round)}</h2><p>{wait ? 'Karte wird geladen …' : round.quick ? 'Schau auf den Fernseher.' : rulesOf(round)[0]}</p>{round.practice && <span className="p-probe">Proberunde ohne Punkte</span>}</div>;
}

/** Die Karte lädt schon während der Spielvorstellung und bleibt über alle Fragen der Runde geöffnet. Sie liegt unsichtbar darunter, solange nicht getippt wird. */
function Geo(p: MP) {
  const { round, act, room, d } = p, mine: LL | null = d.mine, [draft, setDraft] = useDraft<LL | null>(`${room}.${round.rid}`, null), s = useSender(act);
  const [st, setSt] = useState<MapState>('load'), [n, setN] = useState(0), told = useRef(''), live = round.stage === 'open' && !mine;
  useEffect(() => { if (st !== 'ok' || told.current === round.rid) return; told.current = round.rid; void act({ k: 'ready', rid: round.rid }); }, [st, round.rid]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = st === 'bad' && <div className="p-mapbad" role="alert"><p>Die Karte konnte nicht vollständig geladen werden.</p><button type="button" className="p-btn sec" onClick={() => { retryMap(); setSt('load'); setN(n + 1); }}>Noch einmal versuchen</button></div>;
  return <div className="p-geo">
    <div className={live ? 'p-geo-in' : 'p-geo-in off'} aria-hidden={!live}><Ask q={d.prompt} foot={<>{bad}<Go s={s} off={!draft} onClick={() => draft && s.send(draft)}>{draft ? 'Hier ist es' : 'Tippe auf die Karte'}</Go></>}><MapView key={n} kind={d.map} mode="pick" pin={draft} onPin={setDraft} className="p-map" onState={setSt} /></Ask></div>
    {!live && (round.stage === 'intro' ? <><Intro round={round} wait={st === 'load'} />{bad}</> : round.stage === 'reveal' ? <Reveal {...p} /> : mine ? <Sent label="Pin gesetzt" /> : <Late sent={!!mine} />)}</div>;
}
function Glitch(p: MP) {
  const { round, act, room, d } = p, [draft, setDraft] = useDraft<{ x: number; y: number } | null>(`${room}.${round.rid}`, null), s = useSender(act);
  if (round.stage === 'view') return <Wait t="Schau auf den Fernseher" s="Merk dir das Bild ganz genau." />; if (round.stage !== 'open') return <Late sent={!!d.mine} />; if (d.mine) return <Sent label="Stelle markiert" />;
  return <Ask q="Was hat sich verändert?" foot={<Go s={s} off={!draft} onClick={() => draft && s.send(draft)}>{draft ? 'Diese Stelle' : 'Tippe auf die Stelle'}</Go>}><SceneView scene={d.sceneData} marker={draft ?? undefined} onTap={(x: number, y: number) => setDraft({ x, y })} className="p-scene" /></Ask>;
}

// ---- Blind Rank / Sortier's
const Edge = ({ t, up }: { t: string; up?: boolean }) => <small className="p-edge"><Icon n={up ? 'up' : 'down'} />{t}</small>;
function RankSeq(p: MP) {
  const { round, act, d } = p, s = useSender(act), [sel, setSel] = useState<number | null>(null); useEffect(() => setSel(null), [d.step]);
  const mine: (string | null)[] = d.mine ?? Array(d.slots).fill(null), done = round.stage === 'open' && mine.includes(d.item);
  if (round.stage !== 'open') return <Late done />;
  return <Ask q={<span className="p-card" key={d.step}>{d.item}</span>} hint={done ? `Karte ${d.step + 1} von ${d.steps}` : d.prompt} foot={done ? <p className="p-okline"><Icon n="check" /> Liegt. Gleich kommt die nächste Karte.</p> : <Go s={s} off={sel === null} onClick={() => sel !== null && s.send({ step: d.step, slot: sel })}>{sel === null ? 'Wähle einen freien Platz' : `Auf Platz ${sel + 1} legen`}</Go>}>
    <div className="p-slots"><Edge t={d.topLabel} up />{mine.map((t, i) => <button type="button" key={i} disabled={!!t || done} aria-pressed={sel === i} onClick={() => setSel(i)}><b>{i + 1}</b><span>{t ?? (sel === i ? d.item : '')}</span></button>)}<Edge t={d.bottomLabel} /></div></Ask>;
}
/** Fünf Karten auf die Plätze ziehen – oder erst Karte, dann Platz antippen. */
function RankSort(p: MP) {
  const { round, act, room, d } = p, s = useSender(act), pool: { idx: number; text: string }[] = d.pool ?? [], n: number = d.slots ?? 5;
  const [raw, setSlots, clear] = useDraft<(number | null)[]>(`${room}.${round.rid}.sort`, Array(n).fill(null)), [sel, setSel] = useState<number | null>(null), [drag, setDrag] = useState<{ idx: number; x: number; y: number } | null>(null);
  const sent = !!d.mine?.some((x: string | null) => x), cur = raw.length === n ? raw : Array(n).fill(null) as (number | null)[], text = (i: number) => pool.find(x => x.idx === i)?.text ?? '', free = pool.filter(x => !cur.includes(x.idx)), at = (i: number) => cur.indexOf(i);
  if (round.stage !== 'open') return <Late sent={sent} />; if (sent) return <Sent label="Reihenfolge steht" mine={<ol>{d.mine.map((t: string, i: number) => <li key={i}>{t}</li>)}</ol>} />;
  const place = (i: number, pos: number) => { const x = cur.slice(), from = at(i), occ = x[pos]; if (from >= 0) x[from] = occ ?? null; x[pos] = i; setSlots(x); setSel(null); };
  const back = (i: number) => { const x = cur.slice(), f = at(i); if (f >= 0) x[f] = null; setSlots(x); setSel(null); };
  const tapCard = (i: number) => { if (sel === i) return setSel(null); if (sel !== null && at(i) >= 0) return place(sel, at(i)); setSel(i); };
  const down = (e: React.PointerEvent, i: number) => {
    const sx = e.clientX, sy = e.clientY; let mv = false;
    const move = (ev: PointerEvent) => { if (!mv && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) mv = true; if (mv) { ev.preventDefault(); setDrag({ idx: i, x: ev.clientX, y: ev.clientY }); } };
    const up = (ev: PointerEvent) => { for (const [k, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]] as const) window.removeEventListener(k, f as any); setDrag(null); if (!mv) return tapCard(i); const el = document.elementFromPoint(ev.clientX, ev.clientY), sl = el?.closest('[data-slot]') as HTMLElement | null; if (sl) place(i, Number(sl.dataset.slot)); else if (el?.closest('[data-pool]')) back(i); };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const card = (i: number) => <div role="button" tabIndex={0} key={i} data-card={i} className={`p-kc ${sel === i ? 'sel' : ''} ${drag?.idx === i ? 'drag' : ''}`} onPointerDown={e => down(e, i)} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Enter') tapCard(i); }}>{text(i)}</div>;
  return <Ask q={d.prompt} foot={<Go s={s} off={free.length > 0} onClick={async () => { const r = await s.send({ order: cur }); if (r.ok) clear(); }}>{free.length ? `Noch ${free.length} ${free.length === 1 ? 'Karte' : 'Karten'}` : 'Reihenfolge abgeben'}</Go>}>
    <div className="p-pool" data-pool onClick={() => { if (sel !== null && at(sel) >= 0) back(sel); }}>{free.length ? free.map(x => card(x.idx)) : <small>Zum Tauschen eine Karte antippen</small>}</div>
    <div className="p-slots sort"><Edge t={d.topLabel} up />{cur.map((i, pos) => <div key={pos} data-slot={pos} className={`p-slot ${sel !== null ? 'tgt' : ''}`} onClick={() => { if (sel !== null) place(sel, pos); }}><b>{pos + 1}</b>{i !== null && card(i)}</div>)}<Edge t={d.bottomLabel} /></div>
    {drag && <div className="p-kc ghost" style={{ left: drag.x, top: drag.y }}>{text(drag.idx)}</div>}</Ask>;
}

const sortG = (d: any): { pid: string; value: number }[] => (d.guesses ?? []).slice().sort((a: any, b: any) => a.value - b.value);
const Bal = ({ n, probe }: { n: number; probe?: boolean }) => <div className="p-bal"><span>{probe ? 'Übungspunkte' : 'Dein Punktestand'}</span><b className={n < 0 ? 'neg' : ''}>{de(n)}</b></div>;
/** Schätzungen ansehen: keine Uhr, keine Eingabe. Der Showmaster startet die Wettphase. */
function Look({ p }: { p: MP }) {
  const { d, view, pid, round } = p, g = sortG(d);
  return <Ask q="Das sind die Schätzungen" hint={!d.canBet ? 'Niemand hat Punkte zum Wetten. Gleich kommt die Lösung.' : (d.maxBet ?? 0) > 0 ? 'Gleich kannst du wetten, wenn du willst.' : 'Gleich wird gewettet. Ohne Punkte schaust du diesmal zu.'}>
    <Bal n={d.balance ?? 0} probe={round.practice} /><div className={`p-people rows still ${g.length > 4 ? 'duo' : ''}`}>{g.map(x => { const pl = view.players.find(q => q.id === x.pid); return <div key={x.pid}>{pl && <Avatar a={pl.avatar} size={g.length > 4 ? 34 : 42} />}<span>{pl?.name}{x.pid === pid ? ' (du)' : ''}</span><b>{de(x.value)}</b></div>; })}</div></Ask>;
}
/** Freiwilliger Einsatz von 0 bis zur Grenze. Die Grenze prüft der Server; alles auf einmal braucht eine zweite Bestätigung. */
function Wager({ p, s, target, setT, amount, setA }: { p: MP; s: ReturnType<typeof useSender>; target: string | null; setT: (v: string) => void; amount: number; setA: (v: number) => void }) {
  const { d, view, pid, round } = p, have: number = d.balance ?? 0, mx: number = d.maxBet ?? 0, g = sortG(d), who = target && (target === pid ? 'dich selbst' : nameOfPid(view.players, target)), put = (v: number) => setA(Math.max(0, Math.min(mx, Math.trunc(v) || 0))), [sure, setSure] = useState(false), all = amount > 0 && amount === have;
  const quick: [string, number][] = [['0', 0], ['25 %', Math.floor(have * 0.25)], ['50 %', Math.floor(have * 0.5)], [mx < have ? 'Maximum' : 'ALL-IN', mx]], bet = () => s.send({ amount, target }), none = <button type="button" className="p-btn sec" disabled={s.busy} onClick={() => s.send({ amount: 0, target: null })}>Ohne Einsatz weiterspielen</button>;
  if (sure && all && target) return <div className="p-state allin"><h2>ALL-IN?</h2><p>Du setzt <b>alle {de(amount)} Punkte</b> auf {who}.</p><p>Liegt diese Schätzung am nächsten, hast du danach {de(have + amount)}. Sonst hast du 0.</p>{s.msg && <p className="p-err" role="alert">{s.msg}</p>}<button type="button" className="p-btn" disabled={s.busy} onClick={bet}>Ja, alles setzen</button><button type="button" className="p-btn sec" disabled={s.busy} onClick={() => setSure(false)}>Zurück</button></div>;
  return <Ask q="Wer liegt am nächsten?" foot={amount > 0 ? <><Go s={s} off={!target} onClick={() => (all ? setSure(true) : bet())}>{who ? `${de(amount)} auf ${who} setzen` : 'Wähle eine Schätzung'}</Go>{none}</> : <>{s.msg && <p className="p-err" role="alert">{s.msg}</p>}{none}</>}>
    <Bal n={have} probe={round.practice} />
    <div className={`p-people rows ${g.length > 2 ? 'duo' : ''}`}>{g.map(x => { const pl = view.players.find(q => q.id === x.pid); return <button type="button" key={x.pid} aria-pressed={target === x.pid} onClick={() => setT(x.pid)}>{pl && <Avatar a={pl.avatar} size={g.length > 2 ? 34 : 42} />}<span>{pl?.name}{x.pid === pid ? ' (du)' : ''}</span><b>{de(x.value)}</b></button>; })}</div>
    <div className="p-bet p-wager"><label className="p-amt"><span>Dein Einsatz<small>{mx < have ? `höchstens ${de(mx)}` : 'freiwillig'}</small></span><input className="p-in" type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Einsatz als Zahl" value={amount || ''} placeholder="0" onChange={e => put(Number(e.target.value.replace(/\D/g, '')))} /></label>
      <div>{quick.filter(([, v], i) => i === 0 || i === 3 || v < mx).map(([t, v]) => <button type="button" key={t} aria-pressed={amount === v} onClick={() => setA(v)}>{t}</button>)}</div>
      <p className="p-stake">{amount > 0 ? <><span>Richtig: <b className="ok">{de(have + amount)}</b></span> <span>Falsch: <b className="bad">{de(have - amount)}</b></span></> : 'Du musst nichts setzen.'}</p></div></Ask>;
}
function Estimate(p: MP) {
  const { round, act, d, view, pid } = p, mine = d.mine ?? {}, s = useSender(act), [target, setT] = useState<string | null>(null), [amount, setA] = useState(0);
  if (round.stage === 'open') return mine.guess !== undefined ? <Sent label="Dein Tipp steht" mine={`${de(mine.guess)} ${d.unit}`} /> : <TextAnswer p={p} id="est" q={d.prompt} ph={`Antwort in ${d.unit}`} btn="Tipp abgeben" mode="decimal" max={20} wrap={v => ({ value: String(num(v)) })} />;
  if (round.stage === 'look') return <Look p={p} />;
  if (round.stage !== 'bet') return <Late sent={!!mine.bet?.amount} done={d.allIn} />;
  if (d.allIn && !mine.bet && (d.maxBet ?? 0) <= 0) return <Wait t="Diesmal ohne Wette" s={`Zum Setzen brauchst du Punkte. Die ${de(d.points ?? 250)} Punkte für die beste Schätzung kannst du trotzdem gewinnen.`} icon="estimate" />;
  if (mine.bet) return <Sent label={mine.bet.amount ? 'Einsatz steht' : 'Ohne Einsatz dabei'} mine={mine.bet.amount ? `${de(mine.bet.amount)} auf ${nameOfPid(view.players, mine.bet.target)}` : undefined} />;
  if (d.allIn) return <Wager p={p} s={s} target={target} setT={setT} amount={amount} setA={setA} />;
  const g: { pid: string; value: number }[] = (d.guesses ?? []).slice().sort((a: any, b: any) => a.value - b.value), mx = d.maxBet ?? 0;
  return <Ask q="Wem vertraust du?" hint={d.steps ? 'Du kannst auch auf dich selbst setzen. Dein Punktestand darf dabei ins Minus rutschen.' : mx ? `Du hast ${de(d.balance ?? 0)} Punkte. Bis zu ${de(mx)} kannst du setzen.` : 'Ohne Punkte kannst du diesmal nichts setzen.'} foot={<Go s={s} off={amount > 0 && !target} onClick={() => s.send({ amount, target: amount > 0 ? target : null })}>{amount === 0 ? 'Ohne Einsatz weiter' : target ? `${de(amount)} auf ${nameOfPid(view.players, target)} setzen` : 'Wähle einen Tipp'}</Go>}>
    <div className="p-people rows">{g.map(x => { const pl = view.players.find(q => q.id === x.pid); return <button type="button" key={x.pid} aria-pressed={target === x.pid} onClick={() => { setT(x.pid); if (!amount && mx) setA(d.steps ? d.steps.find((b: number) => b > 0) ?? 0 : Math.max(1, Math.floor(mx / 2))); }}>{pl && <Avatar a={pl.avatar} size={46} />}<span>{pl?.name}{x.pid === pid ? ' (du)' : ''}</span><b>{de(x.value)}</b></button>; })}</div>
    {mx > 0 && <div className="p-bet"><div>{(d.steps as number[] ?? [...new Set([0, Math.floor(mx / 2), mx])]).map(b => <button type="button" key={b} aria-pressed={amount === b} onClick={() => setA(b)}>{b === 0 ? 'Nichts' : b === mx && !d.steps ? `Alles, was geht: ${de(b)}` : de(b)}</button>)}</div>{!d.steps && <input type="range" aria-label="Einsatz" min={0} max={mx} value={amount} onChange={e => setA(Number(e.target.value))} />}<p className="p-stake">{amount ? <>Liegt dein Tipp vorn: <b className="ok">+{de(amount)}</b> Sonst: <b className="bad">−{de(amount)}</b></> : 'Ohne Einsatz kannst du nichts gewinnen und nichts verlieren.'}</p></div>}</Ask>;
}
function Code(p: MP) {
  const { round, act, room, d } = p, s = useSender(act), m = d.mine ?? { hints: 0, attempts: 0, solved: false, hintTexts: [] }, [v, setV] = useDraft<string>(`${room}.${round.rid}.code`, ''), [fb, setFb] = useState(''), left = d.maxAttempts - m.attempts;
  if (m.solved) return <Sent label="Geknackt!" />; if (round.stage !== 'open' || left <= 0) return <Late />;
  return <Ask q={d.prompt} hint={fb || `Noch ${left} ${left === 1 ? 'Versuch' : 'Versuche'}`} foot={<Go s={s} off={!v.trim()} onClick={async () => { const a = await s.send({ answer: v }); if (a.ok && a.info?.correct === false) { setFb(`Leider falsch. Noch ${a.info.left}.`); setV(''); } }}>Lösung prüfen</Go>}>{d.display && <pre className="p-code">{d.display}</pre>}{m.hintTexts.map((h: string, i: number) => <p key={i} className="p-note">{h}</p>)}<input className="p-in" autoComplete="off" value={v} placeholder="Deine Lösung" onChange={e => setV(e.target.value)} />{m.hints < d.hintCount && <button type="button" className="p-btn sec" onClick={() => s.send(null, { k: 'hint' })}>Hinweis nehmen (weniger Punkte)</button>}</Ask>;
}
function Unique(p: MP) {
  const { round, d } = p; if (round.stage !== 'open') return <Wait t="Antworten werden geprüft" s="Gleich kommt die Auflösung." icon="glitch" />; if (d.mine) return <Sent mine={d.mine.answer} />;
  return <TextAnswer p={p} id="uni" q={d.prompt} hint="Es zählt nur, was sonst niemand schreibt." ph={d.placeholder || 'Deine Antwort'} btn="Antwort abgeben" max={60} wrap={v => ({ answer: v })} />;
}

const PC = ['#f5b82e', '#56b9ff', '#ff7cc0', '#c3e35a', '#b79bff', '#ff7f5c', '#5fe0e6', '#d9d6e3'];
function Match(p: MP) {
  const { round, act, d } = p, n: number = d.n, final = !!d.mine?.final, s = useSender(act), [pairs, setPairs] = useState<number[]>(d.mine?.pairs ?? Array(n).fill(-1)), [sel, setSel] = useState<{ s: 'L' | 'R'; i: number } | null>(null), dirty = useRef(false);
  useEffect(() => { setPairs(d.mine?.pairs ?? Array(n).fill(-1)); dirty.current = false; }, [round.rid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!dirty.current || final || round.stage !== 'open') return; const t = setTimeout(() => { void act({ k: 'submit', payload: { pairs, final: false } }); dirty.current = false; }, 400); return () => clearTimeout(t); }, [pairs]); // Zwischenstand sichern: bei Zeitablauf zählt er. eslint-disable-line react-hooks/exhaustive-deps
  if (final) return <Sent label="Paare stehen" />; if (round.stage !== 'open') return <Late done />;
  const put = (x: number[]) => { dirty.current = true; setPairs(x); }, own = (r: number) => pairs.indexOf(r), link = (l: number, r: number) => { const x = pairs.map(q => (q === r ? -1 : q)); x[l] = r; put(x); setSel(null); };
  const tap = (side: 'L' | 'R', i: number) => { if (sel && sel.s !== side) return side === 'L' ? link(i, sel.i) : link(sel.i, i); if (sel?.i === i) return setSel(null); const l = side === 'L' ? i : own(i); if (l >= 0 && pairs[l] >= 0) { const x = pairs.slice(); x[l] = -1; put(x); } setSel({ s: side, i }); };
  const done = pairs.filter(x => x >= 0).length, item = (side: 'L' | 'R', t: string, i: number) => { const pic = (side === 'L' ? d.leftImg : d.rightImg)?.[i] && d.media; const o = side === 'L' ? (pairs[i] >= 0 ? i : -1) : own(i); return <button type="button" key={side + i} className={o >= 0 ? 'on' : ''} aria-pressed={sel?.s === side && sel.i === i} style={o >= 0 ? { ['--pc' as any]: PC[o % 8] } : undefined} onClick={() => tap(side, i)}>{pic && <img src={`/api/media/${p.room}/${d.media}/${side}${i}`} alt={t || `Bild ${i + 1}`} />}{t}</button>; };
  return <Ask q={d.prompt} foot={<Go s={s} off={done < n} onClick={() => s.send({ pairs, final: true })}>{done < n ? `${done} von ${n} verbunden` : 'Paare abgeben'}</Go>}><div className="p-match"><div>{d.left.map((t: string, i: number) => item('L', t, i))}</div><svg viewBox={`0 0 100 ${n * 100}`} preserveAspectRatio="none" aria-hidden>{pairs.map((r, i) => r >= 0 && <path key={i} d={`M0 ${i * 100 + 50}C50 ${i * 100 + 50} 50 ${r * 100 + 50} 100 ${r * 100 + 50}`} stroke={PC[i % 8]} fill="none" strokeWidth="5" vectorEffect="non-scaling-stroke" />)}</svg><div>{d.right.map((t: string, i: number) => item('R', t, i))}</div></div></Ask>;
}
function People({ view, ids, extra, sel, onPick }: { view: View; ids: string[]; extra?: ReactNode; sel: string | null; onPick: (id: string) => void }) {
  return <div className="p-people">{ids.map(i => { const p = view.players.find(x => x.id === i); return p && <button type="button" key={i} aria-pressed={sel === i} onClick={() => onPick(i)}><Avatar a={p.avatar} bust size="100%" /><span>{p.name}</span></button>; })}{extra}</div>;
}
function Vote(p: MP) {
  const { round, act, view, d } = p, s = useSender(act), [sel, setSel] = useState<string | null>(null), nm = (i: string) => nameOfPid(view.players, i) || d.candidate?.name;
  if (round.stage !== 'open') return <Late sent={!!d.mine} />; if (d.mine) return <Sent label="Stimme abgegeben" mine={nm(d.mine)} />;
  return <Ask q={d.prompt} hint="Triff die Meinung der Mehrheit." foot={<Go s={s} off={!sel} onClick={() => sel && s.send({ target: sel })}>{sel ? `${nm(sel)} wählen` : 'Wähle eine Person'}</Go>}><People view={view} ids={view.players.map(x => x.id)} sel={sel} onPick={setSel} extra={d.candidate && <button type="button" aria-pressed={sel === d.candidate.id} onClick={() => setSel(d.candidate.id)}><span className="p-host"><HostFace photo={d.candidate.photo} /></span><span>{d.candidate.name}</span></button>} /></Ask>;
}
function Link(p: MP) {
  const { round, d } = p; if (d.mine) return round.stage === 'open' ? <Sent mine={d.mine.answer} /> : <Late sent />; if (round.stage !== 'open') return <Late />;
  return <TextAnswer p={p} id="link" q={d.clues[d.level]} hint={<>Jetzt richtig: <b>{d.points[d.level]} Punkte</b>. Du hast nur einen Versuch.</>} ph="Was wird gesucht?" btn="Antwort abgeben" wrap={v => ({ answer: v })} />;
}
function Twist(p: MP) {
  const { round, d } = p; if (d.mine) return round.stage === 'open' ? <Sent mine={d.mine.answer} /> : <Late sent />; if (round.stage !== 'open') return <Late />;
  return <TextAnswer p={p} id="twist" q={`„${d.twisted}“`} hint="Wie heißt das Original? Du hast nur einen Versuch." ph="Das Original" btn="Antwort abgeben" wrap={v => ({ answer: v })} />;
}
function Race(p: MP) {
  const { round, d } = p, px = round.mode === 'pixel'; if (d.mine) return round.stage === 'open' ? <Sent mine={d.mine.answer} /> : <Late sent />; if (round.stage !== 'open') return <Late />;
  return <TextAnswer p={p} id={round.mode} q={px ? 'Was ist auf dem Bild?' : d.hint || 'Was hörst du?'} hint={<>Jetzt richtig: <b>{d.points[px ? d.level : d.phase]} Punkte</b>. Du hast nur einen Versuch.</>} ph="Deine Antwort" btn="Antwort abgeben" wrap={v => ({ answer: v })} />;
}
function Bluff(p: MP) {
  const { round, act, d } = p, m = d.mine ?? {}, s = useSender(act), [sel, setSel] = useState<string | null>(null);
  if (round.stage === 'open') return m.lie ? <Sent label="Lüge abgegeben" mine={m.lie} /> : <TextAnswer p={p} id="bluff" q={d.prompt} hint="Erfinde eine Antwort, die echt klingt." ph="Deine Erfindung" btn="Lüge abgeben" max={60} wrap={v => ({ lie: v })} />;
  if (round.stage !== 'bet' || !d.options) return <Late sent={!!m.pick} />; if (m.pick) return <Sent mine={d.options.find((o: any) => o.id === m.pick)?.text} />;
  return <Ask q="Welche Antwort ist echt?" hint={d.prompt} foot={<Go s={s} off={!sel} onClick={() => sel && s.send({ option: sel })}>{sel ? 'Diese ist echt' : 'Wähle eine Antwort'}</Go>}><Choice sel={sel} onPick={setSel} opts={d.options.map((o: any) => { const own = (d.ownOptions ?? []).includes(o.id); return { id: o.id, off: own, t: <>{o.text}{own && <small>deine Erfindung</small>}</> }; })} /></Ask>;
}
function Corridor(p: MP) {
  const { round, act, room, d } = p, s = useSender(act), [lo, setLo] = useDraft<string>(`${room}.${round.rid}.lo`, ''), [hi, setHi] = useDraft<string>(`${room}.${round.rid}.hi`, ''), l = num(lo), h = num(hi), full = !!lo.trim() && !!hi.trim() && Number.isFinite(l) && Number.isFinite(h);
  if (round.stage !== 'open') return <Late sent={!!d.mine} />; if (d.mine) return <Sent label="Dein Bereich steht" mine={`${de(d.mine.low)} bis ${de(d.mine.high)} ${d.unit}`} />;
  return <Ask q={d.prompt} hint="Je enger dein Bereich, desto mehr Punkte. Die Lösung muss drinliegen." foot={<Go s={s} off={!full || l > h} onClick={() => s.send({ low: String(l), high: String(h) })}>{full && l > h ? 'Der erste Wert muss kleiner sein' : 'Bereich abgeben'}</Go>}><div className="p-range"><label><span>von</span><input className="p-in" inputMode="decimal" autoComplete="off" value={lo} onChange={e => setLo(e.target.value)} /></label><label><span>bis</span><input className="p-in" inputMode="decimal" autoComplete="off" value={hi} onChange={e => setHi(e.target.value)} /></label></div><p className="p-unit">{d.unit}</p></Ask>;
}
function Mc({ p, q, hint, options, chosen, done }: { p: MP; q: string; hint: string; options: string[]; chosen: number | null; done: boolean }) {
  const s = useSender(p.act), [sel, setSel] = useState<string | null>(null); if (done) return <Sent mine={chosen === null ? undefined : options[chosen]} />;
  return <Ask q={q} hint={hint} foot={<Go s={s} off={sel === null} onClick={() => s.send({ answer: Number(sel) })}>{sel === null ? 'Wähle eine Antwort' : 'Antwort abgeben'}</Go>}><Choice sel={sel} onPick={setSel} opts={options.map((t, i) => ({ id: String(i), t }))} /></Ask>;
}
function Duel(p: MP) {
  const { round, act, view, d } = p, s = useSender(act), [pick, setPick] = useState<string | null>(null), me = d.role === 'duelist', other = nameOfPid(view.players, d.duelists.find((x: string) => x !== p.pid));
  if (round.stage === 'open') { if (me) return <Wait t={`Du gegen ${other}`} s="Die anderen tippen noch, wer gewinnt." icon="duel" />; if (d.mine?.pick) return <Sent label="Tipp steht" mine={nameOfPid(view.players, d.mine.pick)} />;
    return <Ask q="Wer gewinnt das Duell?" foot={<Go s={s} off={!pick} onClick={() => pick && s.send({ winner: pick })}>{pick ? `${nameOfPid(view.players, pick)} gewinnt` : 'Wähle eine Person'}</Go>}><People view={view} ids={d.duelists} sel={pick} onPick={setPick} /></Ask>; }
  if (round.stage === 'bet' && d.question) { if (!me) return <Wait t="Das Duell läuft" s="Schau auf den Fernseher und drück die Daumen." icon="duel" />; const a = d.mine?.ans?.[d.q]; return <Mc key={d.q} p={p} q={d.question.q} hint={`Frage ${d.q + 1} von 3`} options={d.question.options} chosen={a ?? null} done={a !== undefined && a !== null} />; }
  return <Late done />;
}
function Arena(p: MP) {
  const { round, d } = p, m = d.mine ?? {};
  if (round.stage === 'open' && d.question) return m.alive ? <Mc key={d.q} p={p} q={d.question.q} hint={`Frage ${d.q + 1} von ${d.qCount ?? 3}`} options={d.question.options} chosen={m.ans ?? null} done={m.ans !== null && m.ans !== undefined} /> : <Wait t="Du bist raus" s="Schau zu, wer übrig bleibt." icon="arena" />;
  if (round.stage === 'bet') return m.alive ? <Sent label="Weiter dabei!" sub="Gleich kommt die nächste Frage." /> : <Wait t="Du bist raus" s="Schau zu, wer übrig bleibt." icon="arena" />;
  return <Late done />;
}
function Timeline(p: MP) {
  const { round, act, d } = p, s = useSender(act), [sel, setSel] = useState<number | null>(null), A: { year: number; label: string }[] = d.anchors, t = (i: number) => (i === 0 ? `vor ${A[0].year}` : i === A.length ? `nach ${A[A.length - 1].year}` : `${A[i - 1].year} bis ${A[i].year}`);
  if (round.stage !== 'open') return <Late sent={!!d.mine} />; if (d.mine) return <Sent label="Einsortiert" mine={t(d.mine.slot)} />;
  return <Ask q={d.prompt} foot={<Go s={s} off={sel === null} onClick={() => s.send({ slot: sel })}>{sel === null ? 'Wähle eine Stelle' : t(sel)}</Go>}><div className="p-line">{Array.from({ length: A.length + 1 }, (_, i) => <div key={i}><button type="button" aria-pressed={sel === i} onClick={() => setSel(i)}><b>{String.fromCharCode(65 + i)}</b>{sel === i ? 'Hier' : ''}</button>{A[i] && <p><b>{A[i].year}</b>{A[i].label}</p>}</div>)}</div></Ask>;
}
function Panic(p: MP) {
  const { round, act, view, d } = p, s = useSender(act), [code, setCode] = useState(''), [fb, setFb] = useState('');
  if (round.stage !== 'open') return <Late sent={d.solved} />;
  if (d.role !== 'defuser') return <Ask q="Deine Hinweise" hint={`Lies sie laut vor. ${nameOfPid(view.players, d.defuser) || 'Jemand anderes'} gibt den Code ein.`}><ul className="p-clues">{d.myClues.map((c: any) => <li key={c.no}>{c.text}</li>)}{!d.myClues.length && <li>Du hast diesmal keinen Hinweis. Hilf beim Knobeln!</li>}</ul></Ask>;
  const go = async () => { if (code.length !== 3) return; const a = await s.send({ code }); if (a.ok && a.info?.correct === false) { setFb(`${code} ist falsch. Noch ${a.info.left}.`); setCode(''); } };
  return <Ask q="Du gibst den Code ein" hint={fb || 'Frag die anderen nach ihren Hinweisen.'} foot={<Go s={s} off={code.length !== 3} onClick={go}>Code eingeben</Go>}><input className="p-in codein" inputMode="numeric" autoComplete="off" maxLength={3} aria-label="Code, 3 Ziffern" placeholder="000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter') void go(); }} />{d.wrong?.length > 0 && <p className="p-unit">Schon falsch: {d.wrong.join(', ')}</p>}</Ask>;
}
function Impostor(p: MP) {
  const { round, act, view, pid, d } = p, m = d.mine ?? {}, imp = d.role === 'impostor', s = useSender(act), [vote, setVote] = useState<string | null>(null), [guess, setGuess] = useState('');
  const secret = <div className={`p-secret ${imp ? 'imp' : ''}`}><small>{imp ? 'Du bist der Hochstapler' : 'Das geheime Wort'}</small><b>{imp ? `Thema: ${d.topic}` : d.word}</b></div>;
  if (round.stage === 'open') return m.clue ? <Sent label="Hinweis abgegeben" mine={m.clue} /> : <TextAnswer p={p} id="imp" q={secret} hint={imp ? 'Du kennst das Wort nicht. Schreib etwas, das passen könnte.' : 'Gib einen Hinweis mit einem Wort. Verrate nicht zu viel.'} ph="Dein Hinweis" btn="Hinweis abgeben" max={24} wrap={v => ({ clue: v })} />;
  if (round.stage !== 'bet') return <Late sent={!!m.vote} />; if (m.vote) return <Sent label="Verdacht steht" mine={nameOfPid(view.players, m.vote)} />;
  return <Ask q="Wer kennt das Wort nicht?" foot={<Go s={s} off={!vote} onClick={async () => { if (imp && guess.trim()) await s.send({ guess }); await s.send({ vote }); }}>{vote ? `${nameOfPid(view.players, vote)} verdächtigen` : 'Wähle eine Person'}</Go>}>
    <div className="p-people rows">{view.players.filter(x => x.id !== pid).map(x => <button type="button" key={x.id} aria-pressed={vote === x.id} onClick={() => setVote(x.id)}><Avatar a={x.avatar} size={46} /><span>{x.name}</span><b>{d.clues?.find((c: any) => c.pid === x.id)?.clue ?? ''}</b></button>)}</div>{imp && <input className="p-in" autoComplete="off" maxLength={40} placeholder="Rate das Wort (freiwillig)" value={guess} onChange={e => setGuess(e.target.value)} />}</Ask>;
}
function Hilo(p: MP) {
  const { round, act, d, view, pid } = p, s = useSender(act), [slot, setSlot] = useState<number | null>(null), live = round.stage === 'open'; useEffect(() => setSlot(null), [d.k]);
  const val = (v: number) => `${de(v)}${d.unit ? ' ' + d.unit : ''}`;
  if (round.stage === 'locked' || (!live && !d.res)) return <Late done />;
  if (d.variant === 'compare') {
    if (!live) return d.res.right.includes(pid) ? <Sent label="Richtig!" sub="Gleich kommt die nächste Karte." /> : <div className="p-state bad"><span className="p-ring"><Icon n="x" /></span><h2>{d.mine ? 'Leider falsch' : 'Zu spät'}</h2><p>Gleich kommt die nächste Karte.</p></div>;
    const send = (g: string) => { if (!d.mine && !s.busy) void s.send({ guess: g, k: d.k }); };
    return <div className="p-hilo"><p className="ask-h">{d.left.name}: <b>{val(d.left.value)}</b></p><h2>{d.right?.name}</h2>{s.msg && <p className="p-err">{s.msg}</p>}<button type="button" className="hi" aria-pressed={d.mine === 'hi'} disabled={!!d.mine && d.mine !== 'hi'} onClick={() => send('hi')}><Icon n="up" />{d.highLabel}</button><button type="button" className="lo" aria-pressed={d.mine === 'lo'} disabled={!!d.mine && d.mine !== 'lo'} onClick={() => send('lo')}><Icon n="down" />{d.lowLabel}</button></div>;
  }
  if (!live) return d.res.pid !== pid ? <Wait t={`${nameOfPid(view.players, d.res.pid)}: ${d.res.ok ? 'passt!' : 'daneben!'}`} s="Gleich kommt die nächste Karte." icon="hilo" /> : d.res.ok ? <Sent label="Passt!" sub="Gleich kommt die nächste Karte." /> : <div className="p-state bad"><span className="p-ring"><Icon n="x" /></span><h2>{d.res.slot === null ? 'Zu spät' : 'Daneben'}</h2><p>{(d.lives?.[pid] ?? 0) > 0 ? 'Ein Fehler ist noch erlaubt.' : 'Damit bist du in dieser Runde raus.'}</p></div>;
  if (d.turn !== pid) return (d.lives?.[pid] ?? 1) <= 0 ? <Wait t="Du bist raus" s="Schau zu, wie es weitergeht." icon="hilo" /> : <Wait t={`${nameOfPid(view.players, d.turn)} ist dran`} s="Überleg schon mal mit." icon="hilo" />;
  if (d.slot !== null) return <Sent label="Karte gelegt" />;
  const line: any[] = d.line, n = line.length;
  return <Ask q={<span className="p-card">{d.card?.name}</span>} hint="Wo gehört die Karte hin?" foot={<Go s={s} off={slot === null} onClick={() => s.send({ slot, k: d.k })}>{slot === null ? 'Wähle eine Stelle' : 'Hier hinlegen'}</Go>}><div className="p-line hl"><Edge t={d.highLabel} up />{Array.from({ length: n + 1 }, (_, r) => { const i = n - r; return <div key={i}><button type="button" aria-pressed={slot === i} onClick={() => setSlot(i)}><b>{i + 1}</b>{slot === i ? 'Hier' : ''}</button>{i > 0 && <p><b>{val(line[i - 1].value)}</b>{line[i - 1].name}</p>}</div>; })}<Edge t={d.lowLabel} /></div></Ask>;
}
function Lineup(p: MP) {
  const { round, act, d, view, pid, room } = p, s = useSender(act), [slot, setSlot] = useState<number | null>(null), [back, setBack] = useState(false), live = round.stage === 'open', rank = d.variant === 'rank'; useEffect(() => { setSlot(null); setBack(false); }, [d.k]);
  if (round.stage === 'locked' || (!live && !d.res)) return <Late done />;
  const val = (c: any) => rank ? `Platz ${c.value}` : `${/jahr/i.test(d.unit) || (!d.unit && c.value >= 1000 && c.value <= 2100) ? c.value : de(c.value)}${d.unit && !/jahr/i.test(d.unit) ? ' ' + d.unit : ''}`, left = d.lives?.[pid] ?? 0, miss = d.res?.card != null ? d.pool.find((c: any) => c.i === d.res.card) : null, livesText = left === 1 ? 'Du hast noch ein Leben.' : `Du hast noch ${left} Leben.`;
  if (!live) return d.res.pid !== pid ? <Wait t={`${nameOfPid(view.players, d.res.pid)}: ${d.res.ok ? 'passt!' : 'daneben!'}`} s="Gleich geht es weiter." icon="lineup" /> : d.res.ok ? <Sent label="Passt!" sub="Deine Karte bleibt liegen." /> : <div className="p-state bad"><span className="p-ring"><Icon n="x" /></span><h2>{d.res.late ? 'Zu spät' : 'Daneben'}</h2>{miss && <div className="p-mine">{miss.name}</div>}<p>{left > 0 ? `Die Karte geht zurück in die Auswahl. ${livesText}` : 'Damit bist du in dieser Runde raus. Deine Punkte behältst du.'}</p></div>;
  if (d.turn !== pid) return left <= 0 ? <Wait t="Du bist raus" s="Schau zu, wie es weitergeht." icon="lineup" /> : <Wait t={`${nameOfPid(view.players, d.turn)} ist dran`} s={`Überleg schon mal mit. ${livesText}`} icon="lineup" />;
  if (d.slot !== null) return <Sent label="Karte gelegt" />;
  const card = d.pool.find((c: any) => c.i === d.pick), pic = (c: any) => c.img && d.media && <img src={`/api/media/${room}/${d.media}/i${c.i}`} alt="" />;
  if (!card || back) return <Ask q="Welche Karte nimmst du?" hint={d.prompt} foot={s.msg ? <p className="p-err" role="alert">{s.msg}</p> : undefined}><div className="p-cards">{d.pool.map((c: any) => <button type="button" key={c.i} disabled={s.busy} onClick={async () => { if ((await s.send({ card: c.i, k: d.k })).ok) { setBack(false); setSlot(null); } }}>{pic(c)}<span>{c.name}</span></button>)}</div></Ask>;
  const line: any[] = d.line, n = line.length, exact = d.place === 'exact';
  return <Ask q={<span className="p-card">{card.name}</span>} hint={exact ? 'Auf welchen Platz gehört die Karte?' : 'Wo gehört die Karte hin?'} foot={<><Go s={s} off={slot === null} onClick={() => s.send({ card: card.i, slot, k: d.k })}>{slot === null ? 'Wähle eine Stelle' : exact ? `Auf Platz ${slot + 1} legen` : 'Hier hinlegen'}</Go><button type="button" className="p-link" onClick={() => setBack(true)}>Andere Karte nehmen</button></>}>
    {exact ? <div className="p-ranks">{Array.from({ length: d.total }, (_, i) => { const c = d.at?.[i]; return <button type="button" key={i} disabled={!!c} aria-pressed={slot === i} onClick={() => setSlot(i)}><b>{i + 1}</b>{c && <small>{c.name}</small>}</button>; })}</div>
      : <div className="p-line hl"><Edge t={d.lowLabel} up />{Array.from({ length: n + 1 }, (_, i) => <div key={i}><button type="button" aria-pressed={slot === i} onClick={() => setSlot(i)}><b>{i + 1}</b>{slot === i ? 'Hier' : ''}</button>{i < n && <p><b>{val(line[i])}</b>{line[i].name}</p>}</div>)}<Edge t={d.highLabel} /></div>}</Ask>;
}
const MODES: Record<string, (p: MP) => any> = { lineup: Lineup, geo: Geo, rank: p => (p.d.variant === 'sort' ? <RankSort {...p} /> : <RankSeq {...p} />), estimate: Estimate, glitch: Glitch, codebreak: Code, unique: Unique, match: Match, link: Link, vote: Vote, bluff: Bluff, corridor: Corridor, twist: Twist, pixel: Race, sound: Race, duel: Duel, arena: Arena, timeline: Timeline, panic: Panic, impostor: Impostor, hilo: Hilo };

// ---- Auflösung: nur das eigene Ergebnis. Lösung und Erklärung stehen groß auf dem Fernseher.
/** Setz auf mich: die eigene Abrechnung, Zeile für Zeile. */
function EstResult({ round, pid, view }: Pick<PP, 'round' | 'pid' | 'view'>) {
  const rev = round.reveal, g = rev.guesses.find((x: any) => x.pid === pid), b = rev.bets.find((x: any) => x.pid === pid), was: number = rev.before?.[pid] ?? 0, sum = round.results?.[pid] ?? 0, sg = (n: number) => (n > 0 ? `+${de(n)}` : n < 0 ? `−${de(-n)}` : '0'), t = (n: number) => (n > 0 ? 'ok' : n < 0 ? 'bad' : '');
  const R = ({ l, v, c, s }: { l: string; v: string; c?: string; s?: string }) => <div className={s}><span>{l}</span><b className={c}>{v}</b></div>;
  return <div className="p-state bill"><h2>{g?.best ? 'Am nächsten dran!' : b?.won ? 'Gut gewettet!' : b ? 'Wette verloren' : 'Jemand lag näher dran'}</h2><div className="p-bill">
    <R l="Lösung" v={`${de(rev.answer)} ${rev.unit}`} /><R l="Deine Schätzung" v={g ? de(g.value) : 'keine'} /><R s="line" l={round.practice ? 'Übungspunkte vorher' : 'Stand vorher'} v={de(was)} /><R l="Schätzpunkte" v={sg(g?.points ?? 0)} c={t(g?.points ?? 0)} />
    {b ? <R l={`${de(b.amount)} auf ${b.target === pid ? 'dich selbst' : nameOfPid(view.players, b.target)}: ${b.won ? 'gewonnen' : 'verloren'}`} v={sg(b.delta)} c={t(b.delta)} /> : <R l="Wette" v="kein Einsatz" />}
    <R s="line" l="Veränderung" v={sg(sum)} c={t(sum)} /><R s="tot" l="Neuer Stand" v={de(was + sum)} /></div>{round.practice && <span className="p-probe">Nur Probe, zählt nicht</span>}</div>;
}
function Reveal({ round, pid, view }: PP) {
  if (notYet(round).includes(pid)) return <Wait t="Wer war am nächsten dran?" s="Schau auf den Fernseher." icon={round.mode} />;
  if (round.mode === 'estimate' && round.reveal?.allIn) return <EstResult round={round} pid={pid} view={view} />;
  const rev = round.reveal, r = own(round.mode, rev, pid), pts = round.results?.[pid] ?? 0, tone = pts > 0 ? 'ok' : pts < 0 || r.ok === false ? 'bad' : '';
  return <div className={`p-state res ${tone}`}><span className="p-ring"><Icon n={tone === 'ok' ? 'check' : tone === 'bad' ? 'x' : 'glitch'} /></span><h2>{tone === 'ok' ? r.good ?? 'Richtig!' : tone === 'bad' ? r.miss ?? 'Leider falsch' : r.good ?? 'Auflösung'}</h2>{(pts !== 0 || r.played) && <div className={`p-pts ${pts < 0 ? 'neg' : ''}`}>{pts > 0 ? '+' : pts < 0 ? '−' : ''}{de(Math.abs(pts))}</div>}{r.text && <p>{r.text}</p>}{round.practice && <span className="p-probe">Nur Probe, zählt nicht</span>}</div>;
}
/** Zeit und Tempo-Bonus gibt es nur für die vollständig richtige Lösung. */
const tempo = (r: any, full: boolean) => (full && r.ms ? `In ${de(Math.round(r.ms / 100) / 10)} s${r.bonus ? `, Tempo-Bonus +${de(r.bonus)}` : ''}` : undefined);
interface Own { ok?: boolean; played?: boolean; good?: string; miss?: string; text?: string }
function own(mode: string, rev: any, pid: string): Own {
  if (!rev) return {}; const row = rev.rows?.find((x: any) => x.pid === pid);
  if (rev.buzzer) return row?.buzzed ? { ok: row.correct, played: true } : {};
  switch (mode) {
    case 'geo': { const g = rev.guesses.find((x: any) => x.pid === pid); return g ? { played: true, good: `${de(g.km)} km entfernt`, miss: `${de(g.km)} km entfernt` } : {}; }
    case 'estimate': { const g = rev.guesses.find((x: any) => x.pid === pid), b = rev.bets?.find((x: any) => x.pid === pid); return g || b ? { played: true, good: g?.best ? 'Am nächsten dran!' : g ? `Platz ${g.place}` : 'Einsatz', miss: 'Verzockt', text: b?.amount ? (b.delta > 0 ? 'Dein Einsatz hat sich gelohnt.' : 'Dein Einsatz ist weg.') : undefined } : {}; }
    case 'rank': return row?.placed ? { played: true, ok: row.points > 0, good: rev.scoring === 'exact' ? `${row.correct} von 5 richtig` : `${row.correct} von ${row.total} Vergleichen richtig`, miss: 'Alles vertauscht', text: tempo(row, row.correct === 5) } : {};
    case 'match': return row?.submitted ? { played: true, ok: row.correct > 0, good: `${row.correct} von ${rev.pairs.length} Paaren`, miss: 'Kein Paar richtig', text: tempo(row, row.correct === rev.pairs.length) } : {};
    case 'glitch': return row?.tap ? { played: true, ok: row.hit, good: row.hit ? 'Treffer!' : 'Knapp daneben', miss: 'Daneben' } : {};
    case 'codebreak': return row ? { ok: row.solved, played: true } : {};
    case 'unique': { const r = rev.results[pid]; return r ? { played: true, ok: r.kind === 'unique', good: r.kind === 'unique' ? 'Einzigartig!' : 'Mehrfach genannt', miss: r.kind === 'shared' ? 'Hatte noch jemand' : 'Zählt leider nicht' } : {}; }
    case 'vote': return row?.target ? { played: true, ok: row.correct, good: 'Konsens getroffen!', miss: 'Kein Konsens' } : {};
    case 'bluff': return row && (row.lie || row.pick) ? { played: true, ok: row.correct || row.fooled > 0, good: row.knew ? 'Du wusstest es!' : row.correct ? 'Wahrheit erkannt!' : 'Gut gelogen!', miss: 'Reingefallen', text: [row.know ? `Wissen +${de(row.know)}` : '', row.bluff ? `${row.fooled} getäuscht +${de(row.bluff)}` : ''].filter(Boolean).join(', ') || undefined } : {};
    case 'corridor': return row && row.low !== null ? { played: true, ok: row.hit, good: 'Liegt drin!', miss: 'Knapp vorbei ist auch vorbei' } : {};
    case 'duel': return rev.duelists.includes(pid) ? { played: true, ok: rev.winner === pid || !rev.winner, good: rev.winner ? 'Gewonnen!' : 'Unentschieden', miss: 'Verloren' } : rev.picks?.[pid] ? { played: true, ok: rev.picks[pid] === rev.winner, good: 'Richtig getippt!', miss: 'Falsch getippt' } : {};
    case 'arena': return row ? { played: true, ok: row.points > 0, good: row.survived === 3 ? 'Überlebt!' : `${row.survived} von 3 geschafft`, miss: 'Früh erwischt' } : {};
    case 'timeline': return row && row.slot !== null ? { played: true, ok: row.points > 0, good: row.slot === rev.correct ? 'Genau richtig!' : 'Direkt daneben' } : {};
    case 'panic': return { played: true, ok: rev.solved, good: 'Entschärft!', miss: 'Zu spät!' };
    case 'impostor': { const imp = rev.impostor === pid; return { played: true, good: imp ? (rev.caught ? 'Wort erraten!' : 'Unerkannt geblieben!') : 'Enttarnt!', ok: false, miss: imp ? 'Enttarnt!' : 'Falscher Verdacht' }; }
    case 'lineup': return row?.n ? { played: true, ok: row.ok > 0, good: row.alive ? 'Überlebt!' : `${row.ok} von ${row.n} richtig`, miss: 'Nichts getroffen', text: row.alive && row.ok ? `${row.ok} von ${row.n} Karten richtig` : undefined } : {};
    case 'hilo': return row?.n ? { played: true, ok: row.ok > 0, good: `${row.ok} von ${row.n} richtig`, miss: 'Nichts getroffen' } : {};
    default: return row?.answer ? { played: true, ok: row.correct } : {};
  }
}
