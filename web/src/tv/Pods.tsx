// Spielerleiste: jeder Spieler steht an seinem Pult. Immer an derselben Stelle, teilt sich die Breite, passt sich Anzahl und Bildschirm an.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PlayerPublic, RoundView, View } from '../../../shared/types';
import { Avatar, accent, type Mood } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { useCountUp } from '../ui/widgets';
import { Fit, useCanvas } from './Canvas';
import type { Mark } from './marks';

export const TEAM_COLORS = ['#f5b82e', '#56b9ff', '#35d6a4', '#ff7cc0'];
/** Eine Zeile, die sich in der Breite selbst verkleinert (Namen, Punktestände). */
export function One({ children, size, min = 14, className = '' }: { children: string | number; size: number; min?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fit = () => { const e = ref.current; if (!e || !e.clientWidth) return; e.style.fontSize = size + 'px'; const w = e.scrollWidth; if (w > e.clientWidth) { let s = Math.max(min, Math.floor(size * e.clientWidth / w)); e.style.fontSize = s + 'px'; while (s > min && e.scrollWidth > e.clientWidth) e.style.fontSize = --s + 'px'; } };
  useLayoutEffect(fit);
  useEffect(() => { const ro = new ResizeObserver(fit); if (ref.current) ro.observe(ref.current); void document.fonts?.ready.then(fit); return () => ro.disconnect(); }); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className={`one ${className}`} style={{ fontSize: size }}>{children}</span>;
}
function Score({ value, delta, size, run }: { value: number; delta: number; size: number; run: boolean }) {
  const v = useCountUp(value, value - delta, run, 1200);
  return <One className="sc show" size={size}>{v.toLocaleString('de-DE')}</One>;
}

export interface PodOpts { marks?: Record<string, Mark>; mood?: Record<string, Mood>; on?: string[]; dim?: boolean; out?: string[]; delta?: Record<string, number>; practice?: boolean; lives?: Record<string, number>; maxLives?: number; ticks?: boolean; noScore?: boolean; bubbles?: boolean; appear?: number; /** Auflösung läuft noch: Ergebnis dieser Spieler zurückhalten */ wait?: string[] }
export function Pods({ view, o = {}, share = 0.27, late }: { view: View; o?: PodOpts; share?: number; /** Punkte erst nach so vielen Sekunden zeigen (Auflösung läuft noch) */ late?: number }) {
  const { W, H } = useCanvas(), ps = view.players, n = Math.max(1, ps.length);
  const width = Math.min(380, (W - 112 - (n - 1) * 20) / n), h = Math.max(210, Math.min(420, H * share)), stack = width < 285 || ps.some(p => p.name.length + (p.score === null || p.score === undefined || o.noScore ? 0 : p.score.toLocaleString('de-DE').length) > 15);
  const deskH = stack ? 118 : 104, av = Math.min(width * 0.92, (h - deskH) * 1.08), big = width > 240;
  const teams = view.room.teams, [done, setDone] = useState(!late);
  useLayoutEffect(() => { setDone(!late); if (!late) return; const t = setTimeout(() => setDone(true), late * 1000); return () => clearTimeout(t); }, [late]);
  const pod = (p: PlayerPublic) => {
    const held = !!o.wait?.includes(p.id), shown = done && !held, m = held ? undefined : o.marks?.[p.id], on = o.on?.includes(p.id), dl = o.delta?.[p.id] ?? 0, team = teams?.find(t => t.id === p.teamId);
    return (
      <div key={p.id} data-pid={p.id} className={`pod ${on ? 'on' : ''} ${o.dim && !on ? 'dim' : ''} ${o.out?.includes(p.id) ? 'out' : ''} ${p.connected ? '' : 'off'} ${m && o.bubbles && shown ? 't' + m.tone : ''}`} style={{ width, height: h + (o.bubbles ? 92 : 0), ['--c' as any]: accent(p.avatar), animationDelay: o.appear ? `${ps.indexOf(p) * o.appear}s` : undefined }}>
        {o.bubbles && <div className="bub">{m && <div className={`mk ${m.tone}`}><Fit base={big ? 38 : 32} max={1} min={0.4}><b>{m.text}</b>{m.sub && m.text.length <= 24 && <small>{m.sub}</small>}</Fit></div>}</div>}
        <div className="fig" style={{ bottom: deskH - 6, width: av, height: av, marginLeft: -av / 2 }}><Avatar a={p.avatar} bust size="100%" mood={(shown ? o.mood?.[p.id] : undefined) ?? (on ? 'wach' : 'ruhig')} /></div>
        {dl !== 0 && !held && <div className={`delta show ${dl < 0 ? 'neg' : ''} ${o.practice ? 'probe' : ''}`} style={{ bottom: deskH + 8, fontSize: big ? 58 : 42 }}>{dl > 0 ? '+' : '−'}{Math.abs(dl)}</div>}
        {o.lives && <div className="lives" style={{ bottom: deskH + 12 }}>{Array.from({ length: o.maxLives ?? 2 }, (_, i) => <i key={i} className={i < (o.lives![p.id] ?? 0) ? '' : 'x'} />)}</div>}
        <div className={`desk ${stack ? 'stack' : ''}`} style={{ height: deskH }}>
          {team && <i className="tm" style={{ background: TEAM_COLORS[team.color] }} />}
          <One className="nm show" size={stack ? 42 : 48}>{p.name}</One>
          {!o.noScore && p.score !== null && p.score !== undefined && <Score value={p.score} delta={o.practice ? 0 : dl} size={stack ? 48 : 60} run={shown} />}
          {o.ticks && p.answered && <span className="ck"><Icon n="check" /></span>}
        </div>
      </div>);
  };
  if (!teams?.length) return <div className={`pods ${late ? 'late' : ''}`} style={{ gap: 20, ['--late' as any]: `${late ?? 0}s` }}>{ps.map(pod)}</div>;
  return <div className={`pods teams ${late ? 'late' : ''}`} style={{ gap: 20, ['--late' as any]: `${late ?? 0}s` }}>{teams.map(t => { const m = ps.filter(p => p.teamId === t.id); return m.length ? <div key={t.id} className="tgroup" style={{ ['--t' as any]: TEAM_COLORS[t.color] }}><div className="tcap"><One className="show" size={38}>{t.name}</One>{t.score !== null && !o.noScore && <b className="show">{t.score.toLocaleString('de-DE')}</b>}</div><div className="tp">{m.map(pod)}</div></div> : null; })}</div>;
}

/** Buzzer-Blitz: kurzer Strahl genau zu der Figur, die gedrückt hat. */
export function Bolt({ round, view }: { round: RoundView; view: View }) {
  const ref = useRef<HTMLDivElement>(null), last = useRef<string | null>(null), [b, setB] = useState<{ x: number; y: number; c: string; k: number } | null>(null);
  const id = round.buzzer?.active ?? null, key = id ? `${round.buzzer!.gen}${id}` : null;
  useLayoutEffect(() => {
    if (key === last.current) return; last.current = key; if (!id) { setB(null); return; }
    const root = ref.current?.closest('.gtv'), pod = root?.querySelector(`[data-pid="${id}"] .fig`) as HTMLElement | null; if (!root || !pod) return;
    const r = root.getBoundingClientRect(), q = pod.getBoundingClientRect(), k = r.width / (root as HTMLElement).offsetWidth;
    setB({ x: (q.left + q.width / 2 - r.left) / k, y: (q.top - r.top) / k + 30, c: accent(view.players.find(p => p.id === id)!.avatar), k: Date.now() });
    const t = setTimeout(() => setB(null), 900); return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const { W, H } = useCanvas();
  return <div ref={ref} className="boltbox">{b && <div key={b.k} style={{ ['--c' as any]: b.c }}>
    <div className="glow" style={{ background: `radial-gradient(${H * 0.62}px at ${b.x}px ${b.y + 120}px, ${b.c}, transparent 72%)` }} />
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}><path pathLength="1" d={`M${b.x + (b.x < W / 2 ? 150 : -150)} -10 L${b.x + (b.x < W / 2 ? -18 : 18)} ${b.y * 0.52} L${b.x + (b.x < W / 2 ? 66 : -66)} ${b.y * 0.5} L${b.x} ${b.y}`} /></svg></div>}</div>;
}
