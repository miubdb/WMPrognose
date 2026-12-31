// Raum erstellen: Spieleabend, Showformat, Teams – mehr Entscheidungen sind nicht nötig.
import { useEffect, useRef, useState } from 'react';
import type { PickRule, ShowFormat } from '../../../shared/types';
import { api } from '../net';
import { Brand } from '../ui/Brand';
import { Icon } from '../ui/Icon';

export interface HostSession { code: string; key: string; pin?: string }
interface Pack { id: string; ref: string; name: string; show?: boolean; classic?: boolean; format?: ShowFormat; teams?: number; group?: string }
export const FORMATS: { id: ShowFormat; icon: string; t: string; d: string }[] = [
  { id: 'fixed', icon: 'list', t: 'Klassische Show', d: 'Alle Spiele laufen in deiner geplanten Reihenfolge.' },
  { id: 'wall', icon: 'wall', t: 'Spielwand', d: 'Die Spieler wählen am Handy, was als Nächstes kommt.' },
  { id: 'random', icon: 'dice', t: 'Überraschungsshow', d: 'Das nächste Spiel wird ausgelost. Das Finale kommt am Schluss.' },
];
export const PICK_RULES: { id: PickRule; t: string }[] = [{ id: 'turns', t: 'Reihum' }, { id: 'last', t: 'Letzter Platz wählt' }, { id: 'winner', t: 'Sieger der Runde wählt' }];

/** PIN aus dem Showmaster-QR-Code (…/host/CODE#pin=123456). */
export const pinFromHash = () => /^#pin=(\d{6})$/.exec(location.hash)?.[1] ?? '';
export function HostLogin({ code, onSession }: { code?: string; onSession: (s: HostSession) => void }) {
  const [packs, setPacks] = useState<Pack[] | null>(null), [pack, setPack] = useState(''), [format, setFormat] = useState<ShowFormat>('fixed'), [rule, setRule] = useState<PickRule>('turns'), [teams, setTeams] = useState(0), [auto, setAuto] = useState(false), [prac, setPrac] = useState(true);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]), [group, setGroup] = useState(''), [bots, setBots] = useState(0);
  useEffect(() => { void api('/api/groups').then(r => { if (r.ok && Array.isArray(r.data)) setGroups(r.data as any); }); }, []);
  const [pw, setPw] = useState(''), [askPw, setAskPw] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [join, setJoin] = useState(!!code), [rc, setRc] = useState(code ?? ''), [pin, setPin] = useState(pinFromHash), scanned = useRef(!!pin);
  useEffect(() => { if (!scanned.current) return; scanned.current = false; history.replaceState(null, '', location.pathname); void login(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const load = () => api('/api/packs').then(r => { if (!r.ok) return setErr('Der Laptop antwortet nicht. Läuft JANIQUIZITION noch?'); setErr(''); const l = r.data as Pack[], q = new URLSearchParams(location.search).get('abend'); setPacks(l); setPack(p => p || (l.find(x => x.id === q) ?? l.find(x => x.show) ?? l[0])?.id || ''); }); void load(); }, []);
  useEffect(() => { const p = packs?.find(x => x.id === pack); if (p) { setFormat(p.format ?? 'fixed'); setTeams(p.teams ?? 0); setGroup(p.group ?? ''); } }, [packs, pack]);      // Vorauswahl aus der Vorbereitung
  const cur = packs?.find(p => p.id === pack), fixedOnly = !!cur && cur.show === false;
  const create = async () => {
    setBusy(true); setErr(''); const r = await api('/api/rooms', { password: pw, pack, flow: fixedOnly ? 'classic' : 'show', format, pickRule: rule, teams, auto, noPractice: !prac, bots, group: group || undefined }); setBusy(false); const d = r.data as any;
    if (r.ok) return onSession({ code: d.code, key: d.hostKey, pin: d.hostPin });
    if (r.status === 403) { setAskPw(true); return setErr(askPw ? 'Das Passwort stimmt nicht.' : 'Bitte gib das Showmaster-Passwort ein.'); } setErr(d?.message ?? (r.status ? 'Der Raum ließ sich nicht erstellen.' : 'Der Laptop antwortet nicht.'));
  };
  const login = async () => { setBusy(true); setErr(''); const r = await api(`/api/rooms/${rc}/host-login`, { pin }); setBusy(false); if (r.ok) onSession({ code: rc, key: (r.data as any).hostKey, pin }); else setErr(r.status === 404 ? 'Diesen Raum gibt es nicht.' : r.status ? 'Die PIN stimmt nicht.' : 'Der Laptop antwortet nicht.'); };
  return <div className="ph hs"><div className="ask"><div className="ask-b"><div className="p-logo"><Brand /></div>
    {join ? <><h2 className="ask-q">Laufende Show übernehmen</h2><p className="ask-h">Raumcode und PIN stehen auf dem bisherigen Showmaster-Gerät unter „Mehr“.</p><label className="h-f"><span>Raumcode</span><input className="p-in codein" maxLength={5} autoCapitalize="characters" autoComplete="off" value={rc} onChange={e => setRc(e.target.value.toUpperCase().trim())} /></label><label className="h-f"><span>PIN</span><input className="p-in codein" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /></label><button type="button" className="p-link" onClick={() => setJoin(false)}>Neue Show starten</button></>
      : <><label className="h-f"><span>Spieleabend</span><select className="p-in" value={pack} onChange={e => setPack(e.target.value)}>{packs?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}{packs && !packs.length && <option value="">Noch kein Spieleabend vorhanden</option>}</select></label>
        {!fixedOnly && <div className="h-fmt" role="radiogroup" aria-label="Showformat">{FORMATS.map(f => <button type="button" role="radio" key={f.id} aria-checked={format === f.id} onClick={() => setFormat(f.id)}><Icon n={f.icon} /><span><b>{f.t}</b><small>{f.d}</small></span></button>)}</div>}
        {!fixedOnly && format === 'wall' && <Seg label="Wer darf wählen?" v={rule} set={setRule} o={PICK_RULES} />}
        <Seg label="Wertung" v={teams} set={setTeams} o={[{ id: 0, t: 'Einzeln' }, { id: 2, t: '2 Teams' }, { id: 3, t: '3 Teams' }, { id: 4, t: '4 Teams' }]} />
        {groups.length > 0 && <label className="h-f"><span>Spielgruppe</span><select className="p-in" value={groups.some(g => g.id === group) ? group : ''} onChange={e => setGroup(e.target.value)}><option value="">Ohne Gruppe</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        <Check on={prac} set={setPrac} t="Proberunden spielen" /><Check on={auto} set={setAuto} t="Automatisch weiterschalten" s="Du kannst jederzeit anhalten und eingreifen." />
        <Check on={bots > 0} set={v => setBots(v ? 4 : 0)} t="Testmodus" s="Virtuelle Spieler antworten, buzzern und stimmen ab. Zählt nicht zur Historie." />
        {bots > 0 && <Seg label="Virtuelle Spieler" v={bots} set={setBots} o={[2, 3, 4, 6, 8].map(n => ({ id: n, t: String(n) }))} />}
        {askPw && <label className="h-f"><span>Showmaster-Passwort</span><input className="p-in" type="password" value={pw} autoFocus onChange={e => setPw(e.target.value)} /></label>}
        <button type="button" className="p-link" onClick={() => setJoin(true)}>Laufende Show übernehmen</button></>}</div>
    <div className="ask-f">{err && <p className="p-err" role="alert">{err}</p>}{join ? <button className="p-btn" disabled={busy || rc.length < 4 || pin.length < 6} onClick={login}>Übernehmen</button> : <button className="p-btn" disabled={busy || !pack} onClick={create}>{busy ? 'Moment …' : 'Raum öffnen'}</button>}</div></div></div>;
}
export function Seg<T extends string | number>({ label, v, set, o }: { label?: string; v: T; set: (v: any) => void; o: { id: T; t: string }[] }) {
  return <div className="h-f" role="radiogroup" aria-label={label}>{label && <span>{label}</span>}<div className="h-seg">{o.map(x => <button type="button" role="radio" key={String(x.id)} aria-checked={v === x.id} onClick={() => set(x.id)}>{x.t}</button>)}</div></div>;
}
export function Check({ on, set, t, s }: { on: boolean; set: (v: boolean) => void; t: string; s?: string }) {
  return <button type="button" className="h-check" role="switch" aria-checked={on} onClick={() => set(!on)}><span><b>{t}</b>{s && <small>{s}</small>}</span><i /></button>;
}
