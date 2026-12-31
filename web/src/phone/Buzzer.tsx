// Buzzer am Handy: reagiert beim Berühren (nicht erst beim Loslassen), zeigt sofort eine Rückmeldung und schickt den Druckzeitpunkt in Serverzeit mit.
import { useEffect, useRef, useState } from 'react';
import { useTick } from '../ui/widgets';
import { Icon } from '../ui/Icon';
import { buzzPhone, errText, nameOfPid, type PP } from './parts';

export function BuzzerPad({ view, round, act, sync, serverNow, pid }: PP) {
  const b = round.buzzer!, [hit, setHit] = useState(0), [msg, setMsg] = useState(''), last = useRef(b.state); useTick(200);
  useEffect(() => { setHit(0); setMsg(''); }, [b.gen]);
  useEffect(() => { if (last.current !== b.state) { if (b.state === 'me') buzzPhone([90, 50, 90]); if (b.state === 'ready' && last.current !== 'pressed') buzzPhone(35); last.current = b.state; } }, [b.state]);
  const paused = round.pausedLeft !== null && !b.active, st = view.room.showPaused ? 'locked' : hit === b.gen && b.state === 'ready' ? 'pressed' : b.state;
  const press = () => {
    if (st !== 'ready' || !b.open) return; const t = sync?.() ?? { now: serverNow(), u: 60 }; setHit(b.gen); setMsg(''); buzzPhone(60);
    void act({ k: 'submit', payload: { buzz: true, at: t.now, u: t.u, gen: b.gen } }).then(r => { if (!r.ok) { setHit(0); if (!['other_active', 'closed'].includes(r.err ?? '')) setMsg(r.err === 'too_early' ? 'Zu früh gedrückt!' : errText(r.err)); } });
  };
  const left = b.answerUntil ? Math.max(0, b.answerUntil - serverNow()) : 0, total = (b.opts?.answerSeconds ?? 10) * 1000, who = nameOfPid(view.players, b.active);
  const T: Record<string, [string, string]> = {
    ready: [b.gen > 1 ? 'Wieder frei!' : 'Buzzer', 'Drück, sobald du es weißt'], pressed: ['Gedrückt!', 'Wer war am schnellsten?'], me: ['Du bist dran!', 'Sag deine Antwort laut'],
    other: [who || 'Moment', who ? 'antwortet gerade' : 'Jemand war schneller'], out: ['Vorbei', 'Bei dieser Frage bist du raus'], locked: [round.stage === 'open' ? 'Gesperrt' : 'Warte kurz', round.stage === 'open' ? 'Gleich geht es weiter' : 'Gleich kommt die Auflösung'],
  };
  void pid;
  return <div className={`bz bz-${st}`} data-buzzer={st}><button type="button" className="bz-btn" onPointerDown={e => { e.preventDefault(); press(); }} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') press(); }} onContextMenu={e => e.preventDefault()} aria-disabled={st !== 'ready'}>
    <span className="bz-i"><Icon n={st === 'ready' ? 'bolt' : st === 'me' ? 'sound' : st === 'pressed' ? 'time' : st === 'other' ? 'users' : 'lock'} /></span><b>{T[st][0]}</b><small>{paused ? 'Gleich geht es weiter' : T[st][1]}</small>{st === 'me' && <i className="bz-t"><i style={{ transform: `scaleX(${Math.min(1, left / total)})` }} /></i>}</button>
    <p className="bz-w">{msg || (st === 'ready' || st === 'me' ? <><b>{b.worth}</b> Punkte{b.opts?.minus ? `, falsch: −${b.opts.minus}` : ''}</> : ' ')}</p></div>;
}
