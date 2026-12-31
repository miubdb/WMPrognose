// Vollwertige Vektorkarte (MapLibre GL) auf OpenStreetMap-Basis. Kacheln kommen vom eigenen Server (offline: MBTiles-Datei).
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { LngLatBoundsLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { layers, LIGHT } from '@protomaps/basemaps';
import type { MapKind } from '../../../shared/types';
import { MapPins, type Pt } from './MapPins';
import type { LL, MapPin, MapState } from './MapView';

(maplibregl as any).setWorkerUrl?.(workerUrl);

interface Props {
  kind: MapKind; mode: 'pick' | 'show'; pin?: LL | null; onPin?: (ll: LL) => void; pins?: MapPin[]; answer?: LL & { label?: string };
  fit?: boolean; disabled?: boolean; className?: string; uiScale?: number; renderScale?: number; maxzoom: number; aspect: string; onFail: () => void; onState?: (s: MapState) => void;
}
const BOUNDS: Record<MapKind, LngLatBoundsLike> = { germany: [[5.6, 47.0], [15.6, 55.3]], europe: [[-12, 34], [42, 71.5]], world: [[-170, -58], [180, 78]] };
const MAXB: Partial<Record<MapKind, LngLatBoundsLike>> = { germany: [[2.5, 44.5], [18.7, 57.8]], europe: [[-40, 25], [65, 78]] };

// OSM-nahe, gut lesbare Farben
const FLAVOR = { ...LIGHT, background: '#f2efe9', earth: '#f2efe9', water: '#aad3df', water_outline: '#aad3df', park_a: '#c8facc', park_b: '#c8facc', wood_a: '#add19e', wood_b: '#add19e', scrub_a: '#c8d7ab', scrub_b: '#c8d7ab', glacier: '#ffffff', residential: '#e0dfdf', industrial: '#ebdbe8', cemetery: '#aacbaf', boundaries: '#8f7aa8', city_label: '#1d1d24', subplace_label: '#4a4a55', state_label: '#7a6f6a', country_label: '#6a6575' } as typeof LIGHT;

function pinSvg() {
  return '<svg width="34" height="53" viewBox="-17 -47 34 53"><path d="M0 0 C-10 -14 -15 -22 -15 -30 A15 15 0 1 1 15 -30 C15 -22 10 -14 0 0Z" fill="#14d9c0" stroke="#fff" stroke-width="2.5"/><circle cy="-30" r="5.5" fill="#0a0820"/></svg>';
}

export default function MapGL({ kind, mode, pin, onPin, pins = [], answer, fit, disabled, className, uiScale = 1, renderScale = 1, maxzoom, aspect, onFail, onState }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const myPin = useRef<maplibregl.Marker | null>(null);
  const cb = useRef({ onPin, disabled, mode }); cb.current = { onPin, disabled, mode };
  const [spot, setSpot] = useState<{ at: Pt[]; target: Pt | null; W: number; H: number } | null>(null);

  useEffect(() => {
    if (!box.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: box.current,
        style: {
          version: 8,
          glyphs: `${location.origin}/mapfonts/{fontstack}/{range}.pbf`,
          sources: { protomaps: { type: 'vector', tiles: [`${location.origin}/api/maptiles/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: maxzoom, attribution: '© OpenStreetMap-Mitwirkende' } },
          layers: layers('protomaps', FLAVOR, { lang: 'de' }) as any,
        },
        bounds: BOUNDS[kind], fitBoundsOptions: { padding: 6 }, maxBounds: mode === 'show' ? undefined : MAXB[kind], maxZoom: 17.5,
        pixelRatio: Math.max(1, Math.min(3, (window.devicePixelRatio || 1) * renderScale)),
        attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false, fadeDuration: 150, cooperativeGestures: false, canvasContextAttributes: { preserveDrawingBuffer: true },
      });
    } catch { onFail(); return; }
    mapRef.current = map; (box.current as any).__map = map;
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation?.();
    let failures = 0, lost = 0, up = false; const slow = window.setTimeout(() => { if (!up) onState?.('bad'); }, 9000);
    map.on('error', e => { if ((e as any).sourceId === 'protomaps' || (e as any).tile) { if (++lost > 2) onState?.('bad'); } else if (!map.isStyleLoaded() && ++failures > 3) onFail(); });
    map.on('styleimagemissing', e => {      // Ortssymbole (Punkt / Hauptstadt-Ring) selbst zeichnen, kein Sprite nötig
      if (map.hasImage(e.id)) return;
      const n = 24, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!;
      g.fillStyle = '#3a3a46'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(n / 2, n / 2, e.id === 'capital' ? 6 : 4.5, 0, Math.PI * 2); g.stroke(); g.fill();
      if (e.id === 'capital') { g.fillStyle = '#fff'; g.beginPath(); g.arc(n / 2, n / 2, 2, 0, Math.PI * 2); g.fill(); }
      map.addImage(e.id, g.getImageData(0, 0, n, n), { pixelRatio: 2 });
    });
    map.on('load', () => {
      up = true; window.clearTimeout(slow); onState?.(lost ? 'bad' : 'ok');
      if (mode !== 'show') map.setMinZoom(Math.max(0, map.getZoom() - 0.4));
      setReady(true);
    });
    map.on('click', e => {
      const c = cb.current; if (c.mode !== 'pick' || c.disabled) return;
      if ((e.originalEvent.target as HTMLElement)?.closest?.('.maplibregl-marker')) return;
      c.onPin?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    return () => { window.clearTimeout(slow); setReady(false); myPin.current?.remove(); myPin.current = null; map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, maxzoom]);

  // eigener (verschiebbarer) Pin
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    if (mode !== 'pick' || !pin) { myPin.current?.remove(); myPin.current = null; return; }
    if (!myPin.current) {
      const el = document.createElement('div'); el.className = 'glpin'; el.innerHTML = pinSvg();
      const m = new maplibregl.Marker({ element: el, anchor: 'bottom', draggable: true }).setLngLat([pin.lon, pin.lat]).addTo(map);
      m.on('dragend', () => { const p = m.getLngLat(); cb.current.onPin?.({ lat: p.lat, lon: p.lng }); });
      myPin.current = m;
    } else myPin.current.setLngLat([pin.lon, pin.lat]);
    myPin.current.setDraggable(!disabled);
  }, [ready, pin?.lat, pin?.lon, mode, disabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tipps + Ziel (Fernseher/Auflösung)
  const sig = JSON.stringify([pins.map(p => [p.id, p.ll.lat, p.ll.lon, p.color]), answer && [answer.lat, answer.lon, answer.label]]);
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    if (!pins.length && !answer) { setSpot(null); return; }
    const all = [...pins.map(p => p.ll), ...(answer ? [answer] : [])];
    const place = () => { const c = map.getContainer(), px = (l: LL) => { const q = map.project([l.lon, l.lat]); return { x: q.x, y: q.y }; }; setSpot({ at: pins.map(p => px(p.ll)), target: answer ? px(answer) : null, W: c.clientWidth, H: c.clientHeight }); };
    // Ausschnitt so wählen, dass Ziel und alle Tipps sicher im Bild sind – auch wenn sich die Fläche noch ändert.
    const frame = () => { if (fit) { const b = new maplibregl.LngLatBounds(); all.forEach(l => b.extend([l.lon, l.lat])); const c = map.getContainer(), pad = Math.round(Math.min(78 * uiScale, c.clientWidth / 4, c.clientHeight / 4)); map.fitBounds(b, { padding: pad, maxZoom: 10.5, duration: 0 }); } place(); };
    frame(); map.on('resize', frame); map.on('move', place);
    return () => { map.off('resize', frame); map.off('move', place); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig, fit]);

  useEffect(() => { mapRef.current?.setPixelRatio(Math.max(1, Math.min(3, (window.devicePixelRatio || 1) * renderScale))); }, [renderScale]);
  const reset = () => mapRef.current?.fitBounds(BOUNDS[kind], { padding: 6, duration: 400 });
  return (
    <div className={`mapwrap gl ${className ?? ''}`} style={{ aspectRatio: aspect, ['--ui' as any]: uiScale }}>
      <div ref={box} className="glcanvas" />
      {mode === 'pick' && <div className="mapctl">
        <button type="button" aria-label="Vergrößern" onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button type="button" aria-label="Verkleinern" onClick={() => mapRef.current?.zoomOut()}>−</button>
        <button type="button" aria-label="Ganze Karte" className="small" onClick={reset}>⤢</button>
      </div>}
      <div className="mapattr">© OpenStreetMap-Mitwirkende</div>
      {spot && <MapPins pins={pins} at={spot.at} target={spot.target} W={spot.W} H={spot.H} u={uiScale} />}
    </div>
  );
}
