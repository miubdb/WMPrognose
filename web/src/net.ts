// Verbindungsschicht: automatischer Reconnect, Heartbeat, wartende Aktionen, Serveruhr, Wake Lock.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, ServerMsg, View } from '../../shared/types';

export type ConnState = 'connecting' | 'online' | 'offline' | 'kicked' | 'denied';
export interface Ack { reqId: string; ok: boolean; err?: string; dup?: boolean; info?: any }

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export function useGame(role: 'tv' | 'host' | 'player', room: string, key?: string) {
  const [view, setView] = useState<View | null>(null);
  const [conn, setConn] = useState<ConnState>('connecting');
  const [reason, setReason] = useState<string>('');
  const [pendingCount, setPendingCount] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const offset = useRef(0);
  const lastMsg = useRef(Date.now());
  const pending = useRef(new Map<string, { a: Action; resolve: (a: Ack) => void }>());
  const stopped = useRef(false);
  const attempt = useRef(0), born = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  // Uhrabgleich für den Buzzer: viele kurze Messungen, die schnellste gilt. Genauigkeit = halbe Laufzeit dieser Messung.
  const clock = useRef<{ off: number; u: number; t: number }[]>([]);

  const flush = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const [reqId, p] of pending.current) ws.send(JSON.stringify({ t: 'act', reqId, a: p.a }));
  }, []);

  const ping = useCallback(() => { const ws = wsRef.current; if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'sync', c: performance.now() })); }, []);

  const connect = useCallback(() => {
    if (stopped.current) return;
    window.clearTimeout(timer.current);
    const old = wsRef.current;
    if (old && (old.readyState === WebSocket.OPEN || old.readyState === WebSocket.CONNECTING)) return;
    born.current = Date.now();
    setConn(c => (c === 'online' ? c : 'connecting'));
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    wsRef.current = ws;
    // Nur die aktuelle Leitung zählt: Nachrichten einer abgelösten Verbindung dürfen die Ansicht nie zurücksetzen.
    const live = () => wsRef.current === ws;
    ws.onopen = () => {
      if (!live()) return ws.close();
      lastMsg.current = Date.now();
      ws.send(JSON.stringify({ t: 'hello', role, room, key }));
    };
    ws.onmessage = ev => {
      if (!live()) return;
      lastMsg.current = Date.now();
      let m: ServerMsg;
      try { m = JSON.parse(ev.data); } catch { return; }
      switch (m.t) {
        case 'hello_ok': offset.current = m.now - Date.now(); attempt.current = 0; setConn('online'); flush(); clock.current = []; if (role === 'player') for (let i = 0; i < 8; i++) window.setTimeout(ping, i * 130); break;
        case 'state': offset.current = m.view.now - Date.now(); setView(m.view); setConn('online'); break;
        case 'ack': {
          const p = pending.current.get(m.reqId);
          if (p) { pending.current.delete(m.reqId); setPendingCount(pending.current.size); p.resolve(m); }
          break;
        }
        case 'sync': { const n = performance.now(), rtt = n - (m as any).c; clock.current = [...clock.current.filter(x => n - x.t < 90000), { off: (m as any).s + rtt / 2 - n, u: rtt / 2 + 1, t: n }].sort((a, b) => a.u - b.u).slice(0, 12); break; }
        case 'ping': ws.send(JSON.stringify({ t: 'pong' })); break;
        case 'kicked': stopped.current = true; setReason(m.reason); setConn('kicked'); ws.close(); break;
        case 'error': stopped.current = true; setReason(m.err); setConn('denied'); ws.close(); break;
      }
    };
    ws.onclose = () => {
      if (!live()) return;
      wsRef.current = null;
      if (stopped.current) return;
      setConn('offline');
      const delay = Math.min(4000, 400 * 2 ** Math.min(attempt.current++, 4));
      timer.current = window.setTimeout(connect, delay);
    };
    ws.onerror = () => { try { ws.close(); } catch { /* */ } };
  }, [role, room, key, flush, ping]);
  /** Hängende Leitung sofort ablösen, statt auf das Ende ihres Schließens zu warten (kann im WLAN lange dauern). */
  const renew = useCallback(() => { const old = wsRef.current; wsRef.current = null; if (stopped.current) return; setConn('offline'); try { old?.close(); } catch { /* */ } attempt.current = 0; connect(); }, [connect]);

  useEffect(() => {
    stopped.current = false;
    connect();
    const wake = () => {
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING || Date.now() - Math.max(lastMsg.current, born.current) > 12000) renew();
    };
    const onVis = () => { if (document.visibilityState === 'visible') wake(); };
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    const show = (e: PageTransitionEvent) => { if (e.persisted) renew(); else wake(); };        // aus dem Zwischenspeicher zurück: Ansicht ist alt
    window.addEventListener('pageshow', show);
    document.addEventListener('visibilitychange', onVis);
    const dog = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.CLOSING || Date.now() - Math.max(lastMsg.current, born.current) > 14000)) renew();
      else if (!ws && !stopped.current) connect();
      if (role === 'player' && document.visibilityState === 'visible') { ping(); window.setTimeout(ping, 150); }
    }, 3000);
    return () => {
      stopped.current = true;
      window.clearTimeout(timer.current);
      window.clearInterval(dog);
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('pageshow', show);
      document.removeEventListener('visibilitychange', onVis);
      try { wsRef.current?.close(); } catch { /* */ }
    };
  }, [connect, renew]);

  /** Aktion senden. Wird bei Verbindungsverlust automatisch (mit gleicher reqId) wiederholt, bis eine Bestätigung kommt. */
  const act = useCallback((a: Action): Promise<Ack> => {
    const reqId = uid();
    return new Promise(resolve => {
      pending.current.set(reqId, { a, resolve });
      setPendingCount(pending.current.size);
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'act', reqId, a }));
      else connect();
    });
  }, [connect]);

  const serverNow = useCallback(() => Date.now() + offset.current, []);
  const sync = useCallback(() => { const b = clock.current[0]; return b ? { now: performance.now() + b.off, u: Math.min(60, b.u) } : { now: Date.now() + offset.current, u: 60 }; }, []);
  return { view, conn, reason, act, serverNow, sync, pendingCount };
}

/** Screen Wake Lock (wo unterstützt) – wird nach Rückkehr in den Tab neu angefordert. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: any = null;
    let dead = false;
    const req = async () => {
      try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await (navigator as any).wakeLock.request('screen'); } catch { /* nicht verfügbar */ }
    };
    req();
    const onVis = () => { if (document.visibilityState === 'visible' && !dead) req(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { dead = true; document.removeEventListener('visibilitychange', onVis); try { lock?.release(); } catch { /* */ } };
  }, [active]);
}

export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [val, setVal] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : initial; } catch { return initial; }
  });
  const set = useCallback((v: T) => { setVal(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* */ } }, [key]);
  return [val, set];
}
export const store = {
  get<T>(k: string): T | null { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* */ } },
};

export async function api<T = any>(path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  try {
    const r = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) as T };
  } catch {
    return { ok: false, status: 0, data: { err: 'network' } as any };
  }
}
