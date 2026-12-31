// Bilder und Töne vorbereiten – alles direkt im Browser, nichts verlässt den Laptop. Gespeichert wird in der Frage selbst (damit auch in Sicherung und Export).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';

const loadSrc = async (src: string) => { const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; }); return img; };
export async function loadImg(file: File) { const url = URL.createObjectURL(file); try { return await loadSrc(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); } }
const board = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };

/** Kästchen je Kante für die Stufen 1–5; 0 = scharf. */
export const PIX: Record<number, number[]> = { 1: [18, 26, 38, 64, 0], 2: [13, 19, 28, 48, 0], 3: [9, 14, 22, 40, 0] };
const S = 480;
function pixelate(src: HTMLCanvasElement, strength: number): string[] {
  return PIX[strength].map(n => {
    const o = board(S), oc = o.getContext('2d')!; if (!n) { oc.drawImage(src, 0, 0); return o.toDataURL('image/jpeg', 0.85); }
    let cur = src; while (cur.width / 2 > n) { const h = board(Math.floor(cur.width / 2)); h.getContext('2d')!.drawImage(cur, 0, 0, h.width, h.width); cur = h; }      // schrittweise halbieren: jedes Kästchen ist ein echter Mittelwert, Konturen bleiben erkennbar
    const t = board(n); t.getContext('2d')!.drawImage(cur, 0, 0, n, n); oc.imageSmoothingEnabled = false; oc.drawImage(t, 0, 0, S, S); return o.toDataURL('image/png');
  });
}
/** Bild auf ein Quadrat einpassen und in fünf Stufen umrechnen. */
export async function makePixelLevels(src: File | string, strength = 2): Promise<string[]> {
  const img = typeof src === 'string' ? await loadSrc(src) : await loadImg(src), b = board(S), c = b.getContext('2d')!; c.fillStyle = '#1a1f3a'; c.fillRect(0, 0, S, S); const k = Math.min(S / img.width, S / img.height); c.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k);
  return pixelate(b, strength);
}
export async function smallImage(file: File) { const n = 420, img = await loadImg(file), c = board(n), k = Math.max(n / img.width, n / img.height); c.getContext('2d')!.drawImage(img, (n - img.width * k) / 2, (n - img.height * k) / 2, img.width * k, img.height * k); return c.toDataURL('image/jpeg', 0.82); }
/** Bild im eigenen Seitenverhältnis verkleinern. */
export async function fitImage(file: File) { const img = await loadImg(file), k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); let q = 0.85, u = c.toDataURL('image/jpeg', q); while (u.length > 650_000 && q > 0.3) u = c.toDataURL('image/jpeg', q -= 0.15); return u; }

/** Kleines Bildfeld neben einer Eingabe: antippen zum Wählen, x zum Entfernen. */
export function CardImg({ src, set, label, onErr }: { src?: string; set: (u: string | undefined) => void; label: string; onErr: (m: string) => void }) {
  return <span className="cardwrap"><label className="cardimg" title={src ? 'Bild ersetzen' : 'Bild hinzufügen'}>{src ? <img src={src} alt="" /> : <Icon n="img" />}<input type="file" accept="image/*" aria-label={label} onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { set(await smallImage(f)); } catch { onErr('Dieses Bild lässt sich nicht lesen. JPG, PNG und WebP funktionieren.'); } }} /></label>{src && <button type="button" className="imgx" aria-label={`${label} entfernen`} onClick={() => set(undefined)}><Icon n="x" /></button>}</span>;
}

const RATE = 22050, MAXLEN = 30, sec = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function wav(pcm: Float32Array): Promise<string> {
  const len = pcm.length, b = new DataView(new ArrayBuffer(44 + len * 2)), w = (o: number, s: string) => [...s].forEach((x, i) => b.setUint8(o + i, x.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + len * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(new Blob([b.buffer as ArrayBuffer], { type: 'audio/wav' })); });
}
async function cut(src: AudioBuffer, from: number, len: number) { const n = Math.max(1, Math.floor(Math.min(len, src.duration - from) * RATE)), off = new OfflineAudioContext(1, n, RATE), s = off.createBufferSource(); s.buffer = src; s.connect(off.destination); s.start(0, from); return wav((await off.startRendering()).getChannelData(0)); }
/** Audiodatei wählen und den Ausschnitt bestimmen, der gespielt wird. */
export function AudioField({ value, set, label, onErr, removable }: { value: string; set: (u: string) => void; label: string; onErr: (m: string) => void; removable?: boolean }) {
  const [buf, setBuf] = useState<AudioBuffer | null>(null), [from, setFrom] = useState(0), [len, setLen] = useState(10), [busy, setBusy] = useState(false), n = useRef(0), touched = useRef(false);
  const open = async (get: () => Promise<ArrayBuffer>, fresh: boolean) => { setBusy(true); try { const ac = new AudioContext(), b = await ac.decodeAudioData(await get()); void ac.close(); touched.current = fresh; setFrom(0); setLen(Math.min(fresh ? 15 : MAXLEN, b.duration)); setBuf(b); } catch { onErr('Diese Audiodatei lässt sich nicht lesen. MP3, WAV und M4A funktionieren.'); } setBusy(false); };
  useEffect(() => { if (!buf || !touched.current) return; const id = ++n.current, h = setTimeout(async () => { const u = await cut(buf, from, len); if (id === n.current) set(u); }, 250); return () => clearTimeout(h); }, [buf, from, len]);   // eslint-disable-line react-hooks/exhaustive-deps
  const max = buf ? Math.min(MAXLEN, buf.duration - from) : MAXLEN, slide = (l: string, v: number, hi: number, lo: number, on: (x: number) => void) => <label className="slide"><span>{l} <b>{sec(v)} s</b></span><input type="range" min={lo} max={Math.max(lo, hi)} step={0.1} value={v} onChange={e => { touched.current = true; on(Number(e.target.value)); }} /></label>;
  return <div className="field"><span>{label}</span><div className="line"><input type="file" accept="audio/*" aria-label={label} onChange={e => { const f = e.target.files?.[0]; if (f) void open(() => f.arrayBuffer(), true); }} />{value && !buf && <button type="button" className="btn plain" onClick={() => void open(async () => (await fetch(value)).arrayBuffer(), false)}>Ausschnitt ändern</button>}{value && removable && <button type="button" className="iconbtn" aria-label="Aufnahme entfernen" onClick={() => { setBuf(null); set(''); }}><Icon n="x" /></button>}</div>
    {busy && <small>Datei wird gelesen …</small>}{buf && <div className="cut">{slide('Beginnt bei', from, Math.max(0, buf.duration - 0.5), 0, v => { setFrom(v); setLen(l => Math.min(l, buf.duration - v)); })}{slide('Länge', Math.min(len, max), max, 0.5, setLen)}<small>Die Datei ist {sec(buf.duration)} s lang. Höchstens 30 s werden übernommen.</small></div>}{value && <audio controls src={value} />}</div>;
}
