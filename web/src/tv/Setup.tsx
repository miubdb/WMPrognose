// Bild einrichten (vor dem Abend, jederzeit mit Taste „K“ erreichbar) und Hilfe zum Anschluss Laptop ↔ Fernseher.
import { useEffect, useState } from 'react';
import { DEFAULT_AVATAR, BGS, HAIR_NAMES } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { QR } from '../ui/widgets';
import type { PlayerPublic, View } from '../../../shared/types';
import { Canvas, DEFAULT_PREFS, Fit, fitCanvas, SIZE_NAMES, type TvPrefs } from './Canvas';
import { Pods } from './Pods';

const demo = (): View => ({ room: { teams: undefined }, players: ['Alexandra', 'Ben', 'Maximilian', 'Jo'].map((name, i) => ({ id: 'd' + i, name, avatar: { ...DEFAULT_AVATAR, bg: i % BGS.length, skin: i, hair: (i * 2 + 1) % HAIR_NAMES.length, hairColor: i, face: i, acc: i === 1 ? 1 : 0 }, score: [1250, 980, 12450, 725][i], connected: true, answered: false, joinedAt: 0 })) as unknown as PlayerPublic[] }) as unknown as View;
export const goFull = () => { try { const d = document as any; if (d.fullscreenElement) void d.exitFullscreen(); else void document.documentElement.requestFullscreen?.()?.catch(() => { /* vom Browser abgelehnt */ }); } catch { /* */ } };

function Info({ prefs }: { prefs: TvPrefs }) {
  const [, t] = useState(0); useEffect(() => { const h = () => t(x => x + 1); const id = setInterval(h, 1000); window.addEventListener('resize', h); return () => { clearInterval(id); window.removeEventListener('resize', h); }; }, []);
  const px = (v: number) => Math.round(v * (window.devicePixelRatio || 1)), f = fitCanvas(innerWidth, innerHeight, prefs), full = !!document.fullscreenElement || (Math.abs(innerHeight - screen.height) < 3 && Math.abs(innerWidth - screen.width) < 3);
  return <p className="su-info">{full ? 'Vollbild' : 'Fenster'} mit {px(innerWidth)} × {px(innerHeight)} Bildpunkten. Genutzte Fläche: {Math.round(f.W * f.k * f.H * f.k / (innerWidth * innerHeight) * 100)} %.</p>;
}
export function TvSetup({ prefs, onPrefs, onClose }: { prefs: TvPrefs; onPrefs: (p: TvPrefs) => void; onClose?: () => void }) {
  const [tab, setTab] = useState<'bild' | 'hilfe'>('bild'), [bare, setBare] = useState(false), [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => { const h = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && bare) setBare(false); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [bare]);
  const set = (p: Partial<TvPrefs>) => onPrefs({ ...prefs, ...p });
  return (
    <div className="tvsetup">
      <Canvas prefs={prefs}>
        <div className="testframe">{['tl', 'tr', 'bl', 'br'].map(c => <i key={c} className={c} />)}</div>
        <div className="tvtop"><Icon n="link" /><h1 className="show">So sieht dein Fernseher aus</h1></div>
        <div className="st"><div className="two" style={{ gridTemplateColumns: '1fr 26%' }}><Fit max={1.4} base={44}><h2 className="q">Kannst du diese Frage vom Sofa aus bequem lesen?</h2><p className="mut">Alle vier goldenen Ecken müssen ganz zu sehen sein.</p></Fit><div className="qrbox"><QR text="https://example.org/testbild" size={400} /></div></div></div>
        <Pods view={demo()} o={{ bubbles: true, marks: { d0: { text: 'Walkman', tone: 'r' }, d1: { text: 'Taschenrechner', tone: 'w' } }, delta: { d0: 300 }, mood: { d0: 'jubel', d1: 'mist' } }} />
      </Canvas>
      {bare ? <button className="su-back" onClick={() => setBare(false)}>Einstellungen zeigen</button> :
      <aside className="su">
        <div className="su-tabs"><button className={tab === 'bild' ? 'on' : ''} onClick={() => setTab('bild')}>Bild einrichten</button><button className={tab === 'hilfe' ? 'on' : ''} onClick={() => setTab('hilfe')}>Laptop anschließen</button></div>
        {tab === 'bild' ? <div className="su-body">
          <p>Das Bild passt sich von selbst an den Fernseher an. Hier stellst du nur ein, was dir gefällt.</p>
          <h3>Darstellungsgröße</h3>
          <div className="su-seg" role="group" aria-label="Darstellungsgröße">{SIZE_NAMES.map((n, i) => <button key={n} aria-pressed={prefs.size === i} onClick={() => set({ size: i as TvPrefs['size'] })}>{n}</button>)}</div>
          <h3>Rand <output>{prefs.safe} %</output></h3>
          <input type="range" min={0} max={8} step={0.5} value={prefs.safe} aria-label="Sicherheitsabstand zum Bildrand" onChange={e => set({ safe: Number(e.target.value) })} />
          <p className="su-hint">Fehlt eine goldene Ecke, erhöhe den Rand, bis du alle vier siehst.</p>
          <button className="su-btn gold" onClick={goFull}><Icon n="full" /> {full ? 'Vollbild beenden' : 'Vollbild starten'}</button>
          <button className="su-btn" onClick={() => setBare(true)}><Icon n="eye" /> Nur das Testbild zeigen</button>
          <button className="su-btn plain" onClick={() => onPrefs(DEFAULT_PREFS)}>Standard wiederherstellen</button>
          <Info prefs={prefs} />
          <p className="su-hint">Die Einstellung bleibt auf diesem Laptop gespeichert.</p>
        </div> : <div className="su-body">
          <ol className="su-steps">
            <li><b>Kabel einstecken.</b> HDMI-Kabel vom Laptop in den Fernseher. Hat der Laptop nur USB-C, brauchst du einen Adapter.</li>
            <li><b>Eingang wählen.</b> Am Fernseher mit „Source“ oder „Quelle“ den HDMI-Anschluss auswählen.</li>
            <li><b>Bildschirm erweitern.</b> <kbd>Windows</kbd> + <kbd>P</kbd> drücken und „Erweitern“ wählen. So bleibt dein Laptop für dich, der Fernseher zeigt nur die Show.</li>
            <li><b>Fenster hinüberziehen.</b> Dieses Fenster auf den Fernseher ziehen, einmal hineinklicken und <kbd>F11</kbd> drücken.</li>
          </ol>
          <h3>Wenn etwas nicht passt</h3>
          <dl><dt>Ränder abgeschnitten</dt><dd>Am Fernseher das Bildformat auf „Just Scan“, „1:1“ oder „Originalgröße“ stellen. Hilft das nicht, hier den Rand erhöhen.</dd>
            <dt>Kein Ton am Fernseher</dt><dd>In Windows auf das Lautsprecher-Symbol klicken und den Fernseher als Ausgabe wählen.</dd>
            <dt>Beide Bildschirme zeigen dasselbe</dt><dd>Das ist „Duplizieren“. Es funktioniert auch, aber der Laptop zeigt dann ebenfalls nur die Show.</dd>
            <dt>Ohne Kabel</dt><dd><kbd>Windows</kbd> + <kbd>K</kbd> öffnet die kabellose Übertragung. Beim Buzzern ist ein Kabel besser, weil das Bild sonst verzögert ankommt.</dd></dl>
        </div>}
        {onClose && <button className="su-btn gold" onClick={onClose}>Fertig</button>}
      </aside>}
    </div>
  );
}
