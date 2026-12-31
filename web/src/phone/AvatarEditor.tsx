// Figur gestalten: Farbe zuerst (sie kennzeichnet dich auf dem Fernseher), dann Einzelheiten. Alternativ ein eigenes Bild.
import { useRef, useState } from 'react';
import { AVATAR_LIMITS, type Avatar as AvatarT } from '../../../shared/types';
import { ACC_NAMES, Avatar, BGS, FACE_NAMES, HAIR_COLORS, HAIR_NAMES, HAT_NAMES, randomAvatar, SHIRT_COLORS, SHIRT_NAMES, SKINS } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

type K = keyof typeof AVATAR_LIMITS;
const TABS: { id: string; t: string; parts: [K, string[]][]; colors: [K, string[], string][] }[] = [
  { id: 'face', t: 'Gesicht', parts: [['face', FACE_NAMES]], colors: [['skin', SKINS, 'Hautton']] }, { id: 'hair', t: 'Haare', parts: [['hair', HAIR_NAMES]], colors: [['hairColor', HAIR_COLORS, 'Haarfarbe']] },
  { id: 'hat', t: 'Hut', parts: [['hat', HAT_NAMES]], colors: [] }, { id: 'shirt', t: 'Shirt', parts: [['shirt', SHIRT_NAMES]], colors: [['shirtColor', SHIRT_COLORS, 'Shirtfarbe']] }, { id: 'acc', t: 'Extras', parts: [['acc', ACC_NAMES]], colors: [] },
];
/** Bild quadratisch zuschneiden und verkleinern – es verlässt das Handy nur als kleines Bild in Richtung Laptop. */
export async function shrinkPhoto(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }), s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 256;
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2.4, s, s, 0, 0, 256, 256);
    for (const q of [0.85, 0.7, 0.5, 0.35]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 55000) return d; } throw new Error('zu groß');
  } finally { URL.revokeObjectURL(url); }
}
export function AvatarEditor({ value, onChange, photo, onPhoto, taken = [] }: { value: AvatarT; onChange: (a: AvatarT) => void; photo?: string | null; onPhoto?: (d: string | null) => void; taken?: number[] }) {
  const [tab, setTab] = useState('face'), [err, setErr] = useState(''), file = useRef<HTMLInputElement>(null), T = TABS.find(t => t.id === tab)!, set = (k: K, v: number) => onChange({ ...value, photo: undefined, [k]: v });
  const sw = (k: K, cols: string[], label: string) => <div className="ae-sw" role="group" aria-label={label}>{cols.map((c, i) => { const off = k === 'bg' && taken.includes(i) && value.bg !== i; return <button type="button" key={i} disabled={off} aria-pressed={value[k] === i} aria-label={`${label} ${i + 1}${off ? ' (vergeben)' : ''}`} style={{ background: c }} onClick={() => set(k, i)} />; })}</div>;
  return <div className="ae"><div className="ae-top"><Avatar a={{ ...value, photo: photo ?? undefined }} size={136} mood="wach" /><div><button type="button" className="p-btn sec" onClick={() => { onPhoto?.(null); const r = randomAvatar(), free = BGS.map((_, i) => i).filter(i => !taken.includes(i)); onChange(taken.includes(r.bg) && free.length ? { ...r, bg: free[0] } : r); }}><Icon n="swap" /> Würfeln</button>
      {onPhoto && (photo ? <button type="button" className="p-btn sec" onClick={() => onPhoto(null)}><Icon n="x" /> Bild entfernen</button> : <button type="button" className="p-btn sec" onClick={() => file.current?.click()}><Icon n="cam" /> Eigenes Bild</button>)}
      <input ref={file} type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setErr(''); try { onPhoto?.(await shrinkPhoto(f)); } catch { setErr('Dieses Bild lässt sich nicht verwenden. Nimm bitte ein anderes.'); } }} /></div></div>
    {err && <p className="p-err">{err}</p>}<b className="ae-l">Deine Farbe</b>{sw('bg', BGS, 'Farbe')}
    {!photo && <><div className="ae-tabs" role="tablist">{TABS.map(t => <button type="button" role="tab" key={t.id} aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.t}</button>)}</div>
      {T.colors.map(([k, c, l]) => <div key={k}>{sw(k, c, l)}</div>)}{T.parts.map(([k, names]) => <div key={k} className="ae-grid">{Array.from({ length: AVATAR_LIMITS[k] }, (_, i) => <button type="button" key={i} aria-pressed={value[k] === i} aria-label={names[i]} onClick={() => set(k, i)}><Avatar a={{ ...value, photo: undefined, [k]: i }} size="100%" /></button>)}</div>)}</>}</div>;
}
