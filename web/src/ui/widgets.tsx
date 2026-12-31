import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

export function useTick(ms = 200) {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set(x => x + 1), ms); return () => clearInterval(id); }, [ms]);
}

/** Verbleibende Sekunden aus Serverfrist (oder eingefrorener Restzeit). */
export function remaining(round: { deadline: number | null; pausedLeft: number | null } | null, serverNow: () => number): number | null {
  if (!round) return null;
  if (round.pausedLeft !== null) return Math.ceil(round.pausedLeft / 1000);
  if (round.deadline === null) return null;
  return Math.max(0, Math.ceil((round.deadline - serverNow()) / 1000));
}


const isLoopback = (h: string) => /^(localhost|127\.|\[?::1\]?$|0\.0\.0\.0)/i.test(h);
/** Basisadresse, die Smartphones erreichen können. Bei localhost/127.0.0.1 wird die LAN-Adresse vom Server geholt – nie localhost im QR-Code. */
export function useBaseUrl(): { base: string; loopback: boolean; ready: boolean; ambiguous: boolean; candidates: { name: string; url: string; virtual: boolean; preferred: boolean }[] } {
  const loop = isLoopback(location.hostname);
  const [info, setInfo] = useState<any>(null);
  useEffect(() => { if (loop) fetch('/api/netinfo').then(r => r.json()).then(setInfo).catch(() => setInfo({ preferred: null, candidates: [] })); }, [loop]);
  if (!loop) return { base: location.origin, loopback: false, ready: true, ambiguous: false, candidates: [] };
  return { base: info?.preferred ?? '', loopback: true, ready: !!info, ambiguous: !!info?.ambiguous, candidates: info?.candidates ?? [] };
}

export function QR({ text, size = 280 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0a0820', light: '#ffffff' } }).then(setSvg).catch(() => setSvg('')); }, [text]);
  return <div className="qr" data-url={text} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}



export function useCountUp(target: number, from: number, run: boolean, ms = 1400) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (!run) { setV(from); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const f = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - f, 3);
      setV(Math.round(from + (target - from) * e));
      if (f < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, from, run, ms]);
  return v;
}
