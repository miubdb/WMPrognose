// TV-Bühne: eine Leinwand, die IMMER genau in das Fenster passt – unabhängig von Auflösung, Windows-Skalierung, Browserzoom und Seitenverhältnis.
// Die Leinwand ist mindestens 1920×1080 „Bühnenpixel“ groß (bei größerer Darstellung weniger), wird gleichmäßig skaliert (keine Verzerrung) und zentriert.
// Freie Fläche bei anderen Seitenverhältnissen wird nicht verschenkt: Die Leinwand wächst in dieser Richtung mit, das Layout nutzt sie.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { store } from '../net';

export interface TvPrefs { size: 0 | 1 | 2; /** Sicherheitsabstand je Seite in Prozent */ safe: number }
export const DEFAULT_PREFS: TvPrefs = { size: 0, safe: 0 };
export const SIZE_NAMES = ['Normal', 'Groß', 'Extra groß'];
const FACTOR = [1, 1.14, 1.3];
const KEY = 'janiquizition.tv';
export const loadPrefs = (): TvPrefs => { const p = store.get<TvPrefs>(KEY); return { size: [0, 1, 2].includes(p?.size as number) ? p!.size : 0, safe: Math.max(0, Math.min(8, Number(p?.safe) || 0)) }; };
export const savePrefs = (p: TvPrefs) => { store.set(KEY, p); window.dispatchEvent(new Event('tvprefs')); };

export interface Fitted { k: number; W: number; H: number; x: number; y: number }
export function fitCanvas(vw: number, vh: number, p: TvPrefs = DEFAULT_PREFS): Fitted {
  const f = FACTOR[p.size], minW = 1920 / f, minH = 1080 / f, iw = vw * (1 - 2 * p.safe / 100), ih = vh * (1 - 2 * p.safe / 100);
  const k = Math.min(iw / minW, ih / minH);
  const W = Math.min(iw / k, minH * 2.4), H = Math.min(ih / k, minW * 0.8);     // sehr breite/hohe Fenster: mittig statt auseinandergezogen
  return { k, W, H, x: (vw - W * k) / 2, y: (vh - H * k) / 2 };
}
const Ctx = createContext<Fitted>({ k: 1, W: 1920, H: 1080, x: 0, y: 0 });
export const useCanvas = () => useContext(Ctx);

export function useTvPrefs(): [TvPrefs, (p: TvPrefs) => void] {
  const [p, setP] = useState(loadPrefs);
  useEffect(() => { const h = () => setP(loadPrefs()); window.addEventListener('tvprefs', h); window.addEventListener('storage', h); return () => { window.removeEventListener('tvprefs', h); window.removeEventListener('storage', h); }; }, []);
  return [p, savePrefs];
}
/** Vollflächige Bühne im Browserfenster. */
export function Canvas({ prefs, children, tint, className = '' }: { prefs: TvPrefs; children: ReactNode; tint?: string; className?: string }) {
  const [vp, setVp] = useState(() => [window.innerWidth, window.innerHeight]);
  useLayoutEffect(() => {
    let raf = 0; const upd = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setVp(o => (o[0] === window.innerWidth && o[1] === window.innerHeight ? o : [window.innerWidth, window.innerHeight]))); };
    upd(); const ro = new ResizeObserver(upd); ro.observe(document.documentElement);
    const ev = ['resize', 'orientationchange', 'fullscreenchange', 'focus', 'pageshow']; ev.forEach(e => window.addEventListener(e, upd)); document.addEventListener('fullscreenchange', upd);
    const t = window.setInterval(upd, 2000);                              // Bildschirmwechsel (Fenster auf den Fernseher gezogen) meldet nicht jeder Browser
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ev.forEach(e => window.removeEventListener(e, upd)); document.removeEventListener('fullscreenchange', upd); clearInterval(t); };
  }, []);
  const f = fitCanvas(vp[0], vp[1], prefs);
  return <div className={`gtvroot ${className}`} style={{ ['--tint' as any]: tint ?? '#231b48' }}><Board f={f}>{children}</Board></div>;
}
/** Bühne in einem Kasten (Vorschau in der Vorbereitung): füllt die Breite, 16:9. */
export function CanvasBox({ children, tint }: { children: ReactNode; tint?: string }) {
  const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(640);
  useLayoutEffect(() => { const el = ref.current!; const u = () => setW(el.clientWidth || 640); u(); const ro = new ResizeObserver(u); ro.observe(el); return () => ro.disconnect(); }, []);
  return <div ref={ref} className="gtvbox" style={{ height: w * 9 / 16, ['--tint' as any]: tint ?? '#231b48' }}><Board f={fitCanvas(w, w * 9 / 16)}>{children}</Board></div>;
}
function Board({ f, children }: { f: Fitted; children: ReactNode }) {
  return <Ctx.Provider value={f}><div className="gtv" data-canvas={`${Math.round(f.W)}x${Math.round(f.H)}`} style={{ width: f.W, height: f.H, transform: `translate(${f.x}px,${f.y}px) scale(${f.k})` }}>{children}</div></Ctx.Provider>;
}

/** Passt die Schriftgröße seines Inhalts (alles in em) an die verfügbare Fläche an: so groß wie möglich, aber nie abgeschnitten. */
export function Fit({ children, base = 40, max = 1.25, min = 0.3, className = '', align = 'center' }: { children: ReactNode; base?: number; max?: number; min?: number; className?: string; align?: 'center' | 'start' | 'end' }) {
  const box = useRef<HTMLDivElement>(null), inn = useRef<HTMLDivElement>(null);
  const run = useRef(() => {});
  run.current = () => {
    const o = box.current, i = inn.current; if (!o || !i || !o.clientHeight || !o.clientWidth) return;
    const cs = getComputedStyle(o), h = o.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const ok = (s: number) => { i.style.fontSize = `${base * s}px`; return i.scrollHeight <= h + 1 && i.scrollWidth <= i.clientWidth + 1; };
    const search = () => { if (ok(max)) return max; let lo = min, hi = max; for (let n = 0; n < 9; n++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return ok(lo) ? lo : 0; };
    i.classList.remove('brk'); let s = search();
    if (s < Math.min(0.72, max * 0.72)) { i.classList.add('brk'); const t = search(); if (t > s * 1.2 || !s) s = t; else i.classList.remove('brk'); }      // sehr lange Wörter: lieber trennen als winzig werden
    ok(s || min);
  };
  useLayoutEffect(() => { run.current(); });
  useLayoutEffect(() => {
    let raf = 0; const go = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => run.current()); };
    const ro = new ResizeObserver(() => run.current()); ro.observe(box.current!); const mo = new MutationObserver(go); mo.observe(inn.current!, { childList: true, characterData: true, subtree: true });
    document.fonts?.ready.then(go); const im = (e: Event) => { if ((e.target as HTMLElement).tagName === 'IMG') go(); }; const b = box.current!; b.addEventListener('load', im, true);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); b.removeEventListener('load', im, true); };
  }, []);
  return <div ref={box} className={`fit ${className}`} style={{ alignItems: align === 'center' ? 'center' : align === 'start' ? 'flex-start' : 'flex-end' }}><div ref={inn} className="fitin">{children}</div></div>;
}
