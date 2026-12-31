// Spielfiguren: gleiche Merkmale wie bisher (gespeicherte Avatare bleiben gültig), neu gezeichnet und mit Stimmungen.
import { useId, useState } from 'react';
import type { Avatar as AvatarT } from '../../../shared/types';
import { Icon } from './Icon';

export type Mood = 'ruhig' | 'wach' | 'jubel' | 'mist' | 'staun';
export const SKINS = ['#ffdbb4', '#f6cfae', '#e7b083', '#c98a5b', '#9a6240', '#6f432b'];
export const HAIR_COLORS = ['#241a1c', '#5b3524', '#a75a2a', '#d4a64a', '#f2d675', '#b5394e', '#8e44ad', '#cfd8dc'];
export const SHIRT_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#ec407a', '#262626', '#f5f5f5'];
/** Akzentfarben der Spieler: auf Nachtviolett gut unterscheidbar, je Raum einmalig. */
export const BGS = ['#ff7f5c', '#56b9ff', '#c3e35a', '#ff7cc0', '#b79bff', '#ffa93b', '#5fe0e6', '#d9d6e3'];
export const accent = (a: AvatarT) => BGS[a.bg] ?? BGS[0];
export const FACE_NAMES = ['Lächeln', 'Grinsen', 'Schmunzeln', 'Staunen', 'Cool', 'Zunge', 'Zwinkern', 'Entschlossen'];
export const HAIR_NAMES = ['Glatze', 'Kurz', 'Bürste', 'Lang', 'Locken', 'Irokese', 'Dutt', 'Scheitel', 'Afro'];
export const HAT_NAMES = ['Keine', 'Cap', 'Mütze', 'Stirnband', 'Partyhut', 'Krone'];
export const SHIRT_NAMES = ['Uni', 'Streifen', 'Ringel', 'Schärpe', 'Karo'];
export const ACC_NAMES = ['Keine', 'Brille', 'Sonnenbrille', 'Schnurrbart', 'Kopfhörer', 'Ohrring', 'Kriegsbemalung'];
export const DEFAULT_AVATAR: AvatarT = { face: 0, skin: 1, hair: 1, hairColor: 1, hat: 0, shirt: 0, shirtColor: 1, acc: 0, bg: 0 };
export function randomAvatar(): AvatarT {
  const r = (n: number) => Math.floor(Math.random() * n);
  return { face: r(8), skin: r(6), hair: r(9), hairColor: r(8), hat: Math.random() < 0.3 ? 1 + r(5) : 0, shirt: r(5), shirtColor: r(10), acc: Math.random() < 0.5 ? 0 : r(7), bg: r(8) };
}

const D = '#1d1530';
const HEAD = 'M56 88C56 54 76 42 100 42s44 12 44 46c0 36-22 58-44 58S56 124 56 88z';
const eye = (cx: number, rx = 5, ry = 6) => <ellipse key={cx} cx={cx} cy={96} rx={rx} ry={ry} fill={D} />;
const eyes = (rx = 5, ry = 6) => <>{eye(82, rx, ry)}{eye(118, rx, ry)}</>;
const line = (d: string) => <path d={d} fill="none" stroke={D} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />;
const OPEN = <><path d="M80 112h40q-3 23-20 23t-20-23z" fill="#7b1f35" /><path d="M84 112h32v6H84z" fill="#fff" /></>;

function Face({ n, mood }: { n: number; mood: Mood }) {
  if (mood === 'wach') return <>{eyes(6, 7.5)}{line('M87 119q13 6 26 0M73 79q9-5 18-2M109 77q9-3 18 2')}</>;
  if (mood === 'jubel') return <>{OPEN}{line('M74 97q8-10 16 0M110 97q8-10 16 0M73 80q9-7 18-3M109 77q9-4 18 3')}</>;
  if (mood === 'mist') return line('M75 94l14 5M75 101l14-2M125 94l-14 5M125 101l-14-2M86 124q14-11 28 0M73 85l18-5M109 80l18 5');
  if (mood === 'staun') return <>{eyes(7.5, 7.5)}<ellipse cx="100" cy="122" rx="8" ry="10" fill="#7b1f35" />{line('M73 78q9-7 18-3M109 75q9-4 18 3')}</>;
  const brow = 'M73 83q9-5 18-1M109 82q9-4 18 1';
  switch (n) {
    case 1: return <>{eyes()}{OPEN}{line(brow)}</>;
    case 2: return <>{eyes()}{line('M86 121q18 5 30-7M73 83q9-5 18-1M109 78q9-5 18 0')}</>;
    case 3: return <>{eyes(6.5, 7.5)}<ellipse cx="100" cy="122" rx="6.5" ry="8" fill="#7b1f35" />{line('M73 79q9-6 18-2M109 77q9-4 18 2')}</>;
    case 4: return <>{eyes(6, 4)}{line('M72 91h20M108 91h20M88 121h24')}</>;
    case 5: return <>{eyes()}<path d="M94 122h16v8a8 8 0 0 1-16 0z" fill="#ff6b8a" />{line('M84 117q16 9 32 0')}{line(brow)}</>;
    case 6: return <>{eye(82)}{line('M109 97q9-7 18 0M86 118q14 9 28 0M73 83q9-5 18-1')}</>;
    case 7: return <>{eyes()}{line('M73 81l18 5M127 81l-18 5M88 121q12-4 24 0')}</>;
    default: return <>{eyes()}{line('M86 118q14 9 28 0')}{line(brow)}</>;
  }
}
function HairBack({ n, c }: { n: number; c: string }) {
  if (n === 3) return <path d="M52 92C46 30 154 30 148 92l6 72H46z" fill={c} />;
  if (n === 4) return <g fill={c}>{[[60, 66, 27], [140, 66, 27], [78, 42, 27], [122, 42, 27], [52, 96, 20], [148, 96, 20]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>;
  if (n === 6) return <circle cx="100" cy="24" r="19" fill={c} />;
  if (n === 8) return <circle cx="100" cy="68" r="62" fill={c} />;
  return null;
}
const FRONT: Record<number, string> = {
  1: 'M56 88C50 40 78 30 102 32c30 0 48 18 42 56-6-16-12-22-20-26-18 8-44 6-56 2-6 6-9 12-12 24z', 2: 'M55 84c-4-30 14-52 46-52s48 22 44 52c-4-12-8-18-12-21H67c-5 3-9 10-12 21z', 3: 'M54 92c-4-40 16-60 46-60s50 20 46 60c-6-20-22-32-46-33-22 1-38 14-46 33z',
  4: 'M60 76c4-22 18-32 40-32s36 10 40 32c-12-10-26-13-40-13s-28 3-40 13z', 5: 'M84 60C80 34 84 12 100 4c16 8 20 30 16 56q-16-8-32 0z', 6: 'M55 88c-4-36 16-54 45-54s49 18 45 54c-7-18-22-27-45-27s-38 9-45 27z', 7: 'M54 90C48 44 72 26 112 30c26 4 38 26 32 58-4-18-14-28-26-32-14 14-44 14-64 34z', 8: 'M58 82c4-24 18-36 42-36s38 12 42 36c-12-13-26-17-42-17s-30 4-42 17z',
};
function Hat({ n, c }: { n: number; c: string }) {
  switch (n) {
    case 1: return <g><path d="M52 74C50 34 74 24 100 24s50 10 48 50z" fill={c} /><path d="M100 24c26 0 50 10 48 50h-22c0-26-10-42-26-50z" fill="#0002" /><path d="M96 74c30-4 62 0 74 14-24-4-50-6-74-4z" fill={D} /></g>;
    case 2: return <g><path d="M54 74c0-38 18-54 46-54s46 16 46 54z" fill={c} /><rect x="48" y="64" width="104" height="20" rx="10" fill={D} /><circle cx="100" cy="18" r="10" fill={D} /></g>;
    case 3: return <g><path d="M54 78c1-8 2-13 5-18 24-9 58-9 82 0 3 5 4 10 5 18-28-10-64-10-92 0z" fill={c} /><path d="M56 70c26-10 62-10 88 0" fill="none" stroke="#fff8" strokeWidth="4" /></g>;
    case 4: return <g><path d="M66 60L100-14l34 74q-34-14-68 0z" fill={c} /><path d="M82 26q18-7 36 0M74 44q26-10 52 0" stroke="#fff" strokeWidth="5" fill="none" /><circle cx="100" cy="-10" r="9" fill="#f5b82e" /></g>;
    case 5: return <g><path d="M60 62l-4-44 23 20L100 8l21 30 23-20-4 44q-40-12-80 0z" fill="#f5b82e" /><path d="M60 62q40-12 80 0l1-11q-41-12-82 0z" fill="#c98a12" /><circle cx="100" cy="42" r="5" fill="#ff5d6c" /></g>;
    default: return null;
  }
}
function Acc({ n, c }: { n: number; c: string }) {
  switch (n) {
    case 1: return <g fill="#ffffff33" stroke={D} strokeWidth="4.5"><circle cx="82" cy="96" r="15" /><circle cx="118" cy="96" r="15" /><path d="M97 95q3-3 6 0M67 93l-9-3M133 93l9-3" fill="none" /></g>;
    case 2: return <g><path d="M64 88h32l-2 12a12 12 0 0 1-12 8h-6a12 12 0 0 1-11-9zM104 88h32l-1 11a12 12 0 0 1-11 9h-6a12 12 0 0 1-12-8z" fill={D} /><path d="M94 91h12" stroke={D} strokeWidth="5" /><path d="M70 93h9M110 93h9" stroke="#8ab4ff" strokeWidth="3" strokeLinecap="round" /></g>;
    case 3: return <path d="M76 115q12-11 24-3 12-8 24 3-10 5-24 0-14 5-24 0z" fill={D} />;
    case 4: return <g><path d="M52 98C46 36 154 36 148 98" fill="none" stroke={D} strokeWidth="9" /><rect x="43" y="84" width="17" height="32" rx="8" fill={c} /><rect x="140" y="84" width="17" height="32" rx="8" fill={c} /></g>;
    case 5: return <g fill="#f5b82e"><circle cx="55" cy="113" r="5.5" /><circle cx="145" cy="113" r="5.5" /></g>;
    case 6: return <g strokeWidth="5" strokeLinecap="round"><path d="M64 110h16M66 118h13" stroke="#ff5d6c" /><path d="M120 110h16M121 118h13" stroke="#fff" /></g>;
    default: return null;
  }
}
function Shirt({ n, c }: { n: number; c: string }) {
  if (n === 1) return <path d="M58 156v44M80 158v42M100 172v28M120 158v42M142 156v44" stroke={c} strokeWidth="9" opacity=".75" />;
  if (n === 2) return <path d="M30 172h140M24 190h152" stroke={c} strokeWidth="9" opacity=".75" />;
  if (n === 3) return <path d="M56 153l92 47h-36L42 162z" fill={c} opacity=".85" />;
  if (n === 4) return <g fill={c} opacity=".6">{[0, 1, 2].flatMap(i => [0, 1, 2, 3, 4, 5].map(j => ((i + j) % 2 ? <rect key={i + '-' + j} x={40 + j * 20} y={156 + i * 15} width="20" height="15" /> : null)))}</g>;
  return null;
}

/** rounded (Standard) = Kreis mit Akzentfarbe; bust = freigestellte Figur für Pulte und Bühne. */
/** Bild des Showmasters als wählbare Person (sonst neutrales Symbol). */
export function HostFace({ photo }: { photo?: string | null }) {
  const [bad, setBad] = useState(false);
  return photo && !bad ? <img className="hostface" src={photo} alt="" onError={() => setBad(true)} /> : <Icon n="users" size="60%" />;
}
export function Avatar({ a, size = 96, rounded = true, bust = false, mood = 'ruhig', className = '' }: { a: AvatarT; size?: number | string; rounded?: boolean; bust?: boolean; mood?: Mood; className?: string }) {
  const id = useId(), c = accent(a), skin = SKINS[a.skin] ?? SKINS[0], hair = HAIR_COLORS[a.hairColor] ?? HAIR_COLORS[0], hat = SHIRT_COLORS[a.shirtColor] ?? c;
  if (a.photo) return (
    <svg className={`av ${className}`} width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="Spielerbild" style={{ display: 'block' }}>
      <clipPath id={id}><circle cx="100" cy="100" r="90" /></clipPath><circle cx="100" cy="100" r="98" fill={c} /><image href={a.photo} x="10" y="10" width="180" height="180" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
    </svg>);
  const cy = mood === 'jubel' ? -7 : mood === 'mist' ? 5 : 0;
  const box = bust ? '0 -20 200 220' : '10 -8 180 180';
  return (
    <svg className={`av ${className}`} width={size} height={size} viewBox={box} preserveAspectRatio="xMidYMax meet" style={bust ? { display: 'block' } : { borderRadius: rounded ? '50%' : 12, background: '#2f2753', overflow: 'hidden', display: 'block' }} role="img" aria-label="Avatar">
      <clipPath id={id}><path d={HEAD} /></clipPath><clipPath id={id + 's'}><path d="M22 200c2-32 22-46 58-50h40c36 4 56 18 58 50z" /></clipPath>
      <g transform={`translate(0 ${cy})`}><HairBack n={a.hair} c={hair} /></g>
      <path d="M22 200c2-32 22-46 58-50h40c36 4 56 18 58 50z" fill={c} /><g clipPath={`url(#${id}s)`}><Shirt n={a.shirt} c={hat} /><path d="M120 150c36 4 56 18 58 50h-46c4-20 0-38-12-50z" fill="#0002" /></g>
      <g transform={`translate(0 ${cy})`}>
        <path d="M84 130h32v24q-16 14-32 0z" fill={skin} /><path d="M84 138q16 16 32 0v12q-16 10-32 0z" fill="#0003" />
        <circle cx="55" cy="97" r="10" fill={skin} /><circle cx="145" cy="97" r="10" fill={skin} /><path d={HEAD} fill={skin} />
        <g clipPath={`url(#${id})`}><path d="M122 36h40v120H96c24-20 32-60 26-120z" fill="#0001" /></g>
        <path d="M99 100q-6 9 3 10" fill="none" stroke="#0004" strokeWidth="3.5" strokeLinecap="round" />
        <Face n={a.face} mood={mood} />{FRONT[a.hair] && <path d={FRONT[a.hair]} fill={hair} />}<Acc n={a.acc} c={c} /><Hat n={a.hat} c={hat} />
      </g>
    </svg>
  );
}
