// Auflösung auf der Karte: Ziel als goldener Stern, Tipps mit Avatar und Entfernung. Liegt etwas übereinander, rückt der Avatar zur Seite und eine Linie zeigt auf den echten Punkt.
import { Avatar } from './Avatar';
import type { MapPin } from './MapView';

export interface Pt { x: number; y: number }
interface Box { x: number; y: number; w: number; h: number }
const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Freie Plätze für die Avatare suchen: am liebsten genau auf dem Tipp, sonst so nah wie möglich, nie übereinander, nie auf dem Ziel, nie außerhalb. */
export function spread(pts: Pt[], target: Pt | null, W: number, H: number, u: number, labels: boolean): Pt[] {
  const r = 24 * u, bw = (labels ? 104 : 52) * u, bh = (labels ? 78 : 52) * u, box = (p: Pt): Box => ({ x: p.x - bw / 2, y: p.y - r - 2 * u, w: bw, h: bh }), out: Pt[] = Array(pts.length);
  const star: Box[] = target ? [{ x: target.x - 30 * u, y: target.y - 30 * u, w: 60 * u, h: 60 * u }] : [], taken: Box[] = [...star];
  const order = pts.map((_, i) => i).sort((a, b) => { const d = (i: number) => (target ? Math.hypot(pts[i].x - target.x, pts[i].y - target.y) : pts[i].x); return d(b) - d(a); });
  for (const i of order) {
    const p = pts[i], away = target ? Math.atan2(p.y - target.y, p.x - target.x) : -Math.PI / 2; let best = p, cost = Infinity;
    for (let ring = 0; ring <= 14; ring++) for (let a = 0; a < (ring ? 16 : 1); a++) {
      const w = away + (a % 2 ? -1 : 1) * Math.ceil(a / 2) * (Math.PI / 8), d = ring * 22 * u, q = { x: p.x + Math.cos(w) * d, y: p.y + Math.sin(w) * d }, b = box(q);
      const outside = Math.max(0, -b.x) + Math.max(0, -b.y) + Math.max(0, b.x + b.w - W) + Math.max(0, b.y + b.h - H);
      const c = d + a * 2 * u + outside * 50 + taken.filter(t => hit(t, b)).length * 4000 * u + (ring ? pts.filter((o, j) => j !== i && hit({ x: o.x - 6 * u, y: o.y - 6 * u, w: 12 * u, h: 12 * u }, b)).length * 60 * u : 0);
      if (c < cost) { cost = c; best = q; }
    }
    out[i] = best; taken.push(box(best));
  }
  return out;
}

export function MapPins({ pins, at, target, W, H, u }: { pins: MapPin[]; at: Pt[]; target: Pt | null; W: number; H: number; u: number }) {
  if (!W || !H || at.length !== pins.length) return null;
  const pos = spread(at, target, W, H, u, pins.some(p => p.label)), r = 24 * u;
  return <div className="mpins"><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
    {pins.map((p, i) => { const c = p.color ?? '#8b5cf6', far = Math.hypot(pos[i].x - at[i].x, pos[i].y - at[i].y) > r * 0.5, st = { animationDelay: `${(p.delay ?? 0) + 0.2}s` }; return !p.hide && <g key={p.id} className="mpl" style={st}>
      {target && <><path d={`M${target.x} ${target.y}L${at[i].x} ${at[i].y}`} stroke="#0e0b20" strokeOpacity=".55" strokeWidth={5.5 * u} /><path d={`M${target.x} ${target.y}L${at[i].x} ${at[i].y}`} stroke={c} strokeWidth={3.2 * u} strokeDasharray={`${9 * u} ${5 * u}`} /></>}
      {far && <><path d={`M${at[i].x} ${at[i].y}L${pos[i].x} ${pos[i].y}`} stroke="#fff" strokeWidth={3 * u} /><circle cx={at[i].x} cy={at[i].y} r={6 * u} fill={c} stroke="#fff" strokeWidth={2 * u} /></>}</g>; })}</svg>
    {target && <div className="mpstar" style={{ left: target.x, top: target.y, width: 56 * u, height: 56 * u }}><i /><svg viewBox="-24 -24 48 48"><path d="M0 -22 L6.5 -7 L22 -6 L10 4 L14 20 L0 11 L-14 20 L-10 4 L-22 -6 L-6.5 -7Z" fill="#f5b82e" stroke="#2a1800" strokeWidth="2.5" strokeLinejoin="round" /></svg></div>}
    {pins.map((p, i) => !p.hide && <div key={p.id} className={`mpa ${p.best ? 'best' : ''}`} style={{ left: pos[i].x, top: pos[i].y, ['--pc' as any]: p.color ?? '#8b5cf6', animationDelay: `${p.delay ?? 0}s` }}><span style={{ width: r * 2, height: r * 2, borderWidth: 3 * u }}>{p.avatar && <Avatar a={p.avatar} size={r * 1.8} />}</span>{p.label && <b style={{ fontSize: 19 * u }}>{p.label}</b>}</div>)}</div>;
}
