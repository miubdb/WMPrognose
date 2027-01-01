// Verwaltung: Anmeldung, Navigation und Wechsel zwischen den fünf Bereichen.
import { useEffect, useRef, useState } from 'react';
import './admin.css';
import { Brand } from '../ui/Brand';
import { Icon } from '../ui/Icon';
import { adm, errText } from './api';
import { EveningEditor } from './Evening';
import { Help } from './Help';
import { Create, Mine, Start, transfer, type Nav, type Page } from './Home';
import { blocked, LibProvider, summary, todoOf, useLib } from './lib';
import { Library } from './Library';
import { Played, type Tab as PTab } from './Played';
import { Settings } from './Settings';
import { useUpdate } from './Update';
import { guard, Toast, useToast } from './ui';

export function Admin() {
  const [state, setState] = useState<'loading' | 'in' | 'out' | 'setup' | 'first'>('loading'), [local, setLocal] = useState(true), [health, setHealth] = useState<any>(null), online = health?.mode === 'online';
  useEffect(() => {
    void Promise.all([fetch('/api/health').then(r => r.json()).catch(() => null), adm('GET', '/me')]).then(([h, r]) => { setHealth(h); setLocal(r.data?.local !== false); setState(r.status === 503 || (h?.mode === 'online' && (!h.storage?.configured || !h.admin?.passwordConfigured)) ? 'setup' : r.data?.setup ? 'first' : r.ok ? 'in' : 'out'); });
    const f = () => setState('out'); window.addEventListener('outplay-admin-401', f); return () => window.removeEventListener('outplay-admin-401', f);
  }, []);
  if (state === 'loading') return <div className="ad gate" />;
  if (state === 'setup') return <Setup health={health} />;
  if (state === 'first') return <FirstSetup local={local} onDone={() => { try { localStorage.setItem('adm.welcome', '1'); } catch { /* */ } setState('in'); }} />;
  if (state === 'out') return <Login onIn={() => setState('in')} online={online} />;
  return <LibProvider online={online}><Shell onOut={() => setState('out')} online={online} version={health?.version} /></LibProvider>;
}
const Gate = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="ad gate"><main><div className="blogo"><Brand /></div><h1>{title}</h1>{children}</main></div>;

function Setup({ health }: { health: any }) {
  const st = !!health?.storage?.configured, pw = !!health?.admin?.passwordConfigured;
  return <Gate title="Einrichtung nötig"><ol className="helpsteps"><li className={st ? 'done' : ''}><b>Speicher{st ? ' ist verbunden' : ''}.</b> Im Vercel-Projekt unter Storage einen privaten Blob-Speicher verbinden.</li><li className={pw ? 'done' : ''}><b>Passwort{pw ? ' ist gesetzt' : ''}.</b> Unter Settings, Environment Variables die Variable <code>ADMIN_PASSWORD</code> mit mindestens 12 Zeichen anlegen.</li><li><b>Neu starten.</b> Das neueste Deployment mit „Redeploy“ neu starten und diese Seite neu laden.</li></ol></Gate>;
}
function FirstSetup({ local, onDone }: { local: boolean; onDone: () => void }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), ok = pw.length >= 12 && pw === pw2;
  if (!local) return <Gate title="Willkommen"><p>Das Passwort lässt sich aus Sicherheitsgründen nur direkt an dem Computer festlegen, auf dem JANIQUIZITION läuft. Öffne dort <code>http://localhost:8080/admin</code>.</p></Gate>;
  return <Gate title="Willkommen"><p>Leg ein Passwort fest, damit nur du Fragen und Spieleabende ändern kannst. Mitspieler brauchen es nicht.</p>
    <form onSubmit={async e => { e.preventDefault(); if (!ok) return; setBusy(true); setErr(''); const r = await adm('POST', '/setup', { password: pw, confirm: pw2 }); setBusy(false); if (r.ok) onDone(); else setErr(errText(r)); }}>
      <label className="field"><span>Passwort</span><input type="password" autoFocus autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /><small>{pw.length >= 12 ? 'Lang genug.' : `Mindestens 12 Zeichen, noch ${12 - pw.length}. Am besten ein Satz, den du dir merkst.`}</small></label>
      <label className="field"><span>Passwort wiederholen</span><input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />{pw2 && pw !== pw2 && <small className="bad">Die beiden sind noch nicht gleich.</small>}</label>
      {err && <p className="bad" role="alert">{err}</p>}<button className="btn primary huge" disabled={!ok || busy}>Passwort speichern</button></form></Gate>;
}
function Login({ onIn, online }: { onIn: () => void; online?: boolean }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <Gate title="Spieleabende vorbereiten"><form onSubmit={async e => { e.preventDefault(); if (!pw) return; setBusy(true); setErr(''); const r = await adm('POST', '/login', { password: pw }); setBusy(false); if (r.ok) onIn(); else setErr(errText(r)); }}>
    <label className="field"><span>Passwort</span><input type="password" autoFocus autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>{err && <p className="bad" role="alert">{err}</p>}<button className="btn primary huge" disabled={!pw || busy}>Anmelden</button></form>
    <details className="more"><summary>Passwort vergessen?</summary><p>{online ? <>Es steht als Variable <code>ADMIN_PASSWORD</code> im Vercel-Projekt.</> : <>Im Programmordner <b>JANIQUIZITION-PASSWORT-ZURUECKSETZEN.bat</b> doppelklicken. Danach legst du hier ein neues fest. Fragen, Spieleabende und Spielstände bleiben erhalten.</>}</p></details></Gate>;
}

const NAV: { id: Page; t: string; s: string; i: string }[] = [{ id: 'start', t: 'Spieleabend starten', s: 'Starten', i: 'play' }, { id: 'new', t: 'Spieleabend erstellen', s: 'Erstellen', i: 'plus' }, { id: 'mine', t: 'Meine Spieleabende', s: 'Abende', i: 'list' }, { id: 'questions', t: 'Fragenbibliothek', s: 'Fragen', i: 'quest' }, { id: 'played', t: 'Gespielte Abende', s: 'Historie', i: 'timeline' }, { id: 'settings', t: 'Einstellungen', s: 'Mehr', i: 'gear' }];
interface At { page: Page; edit?: string; step?: number; sub?: string }
const read = (): At => { const [p, id, s] = location.hash.slice(1).split('/'); return p === 'abend' && id ? { page: 'mine', edit: decodeURIComponent(id), step: Math.max(0, Math.min(3, Number(s) - 1 || 0)) } : { page: NAV.some(n => n.id === p) ? (p as Page) : 'start', sub: id ? decodeURIComponent(id) : undefined }; };

function Shell({ onOut, online, version }: { onOut: () => void; online: boolean; version?: string }) {
  const lib = useLib(), [at, setAt] = useState<At>(read), u = useUpdate(() => void lib.reload()), t = useToast();
  const [help, setHelp] = useState(() => { try { if (localStorage.getItem('adm.welcome') === '1') { localStorage.removeItem('adm.welcome'); return true; } } catch { /* */ } return false; });
  useEffect(() => { const h = () => setAt(read()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  /** Vor jedem Wechsel wird Offenes gespeichert; klappt das nicht, bleibt man auf der Seite. */
  const to = async (hash: string) => { if (guard.dirty && guard.flush && !(await guard.flush())) return t.show('Noch nicht gespeichert. Bitte die Meldung oben beachten.'); if (location.hash.slice(1) === hash) setAt(read()); else location.hash = hash; };
  const nav: Nav = { go: p => void to(p), edit: (id, step = 0) => void to(`abend/${encodeURIComponent(id)}/${step + 1}`), start: id => void begin(id) };
  const begin = async (id: string) => {
    const p = lib.packs.find(x => x.id === id), r = await adm('POST', `/packs/${id}/sync`);
    if (r.ok && !r.data.ready && !(p?.status === 'published' && !p.show?.length)) { t.show('Der Abend ist noch nicht spielbar. Die offenen Punkte stehen hier.'); return nav.edit(id, 3); }
    try { localStorage.setItem('adm.last', id); } catch { /* */ } if (online) { const x = await transfer(id, p?.name ?? 'Spieleabend'); t.show(x.ok ? 'Heruntergeladen. Am Laptop unter Einstellungen, Sicherung einlesen.' : errText(x)); } else location.href = `/host?abend=${encodeURIComponent(id)}`;
  };
  // Spielbare Abende, die noch als Entwurf geführt werden, gleich übernehmen: „fertig“ heißt überall dasselbe.
  const tried = useRef(new Set<string>());
  useEffect(() => { void (async () => {
    let any = false; for (const p of lib.packs) { const k = `${p.id}@${p.updated}`; if (p.status !== 'draft' || p.template || !p.show?.length || p.id === at.edit || tried.current.has(k) || todoOf(p, summary(p, lib).rounds).length) continue;
      tried.current.add(k); const r = await adm('POST', `/packs/${p.id}/sync`); if (!r.ok) continue; if (r.data.ready) blocked.delete(p.id); else blocked.set(p.id, r.data.errors[0] ?? 'Der Abend ist noch nicht spielbar.'); any = true; }
    if (any) await lib.reload(); })(); }, [lib.packs, at.edit]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = !at.edit || lib.packs.some(p => p.id === at.edit);
  return <div className="ad app"><nav className="side" aria-label="Hauptnavigation"><div className="blogo"><Brand /></div>{NAV.map(n => <button key={n.id} aria-current={at.page === n.id ? 'page' : undefined} onClick={() => nav.go(n.id)}><Icon n={n.i} /><span className="lg">{n.t}</span><span className="sm">{n.s}</span></button>)}<small className="where">{online ? 'Online-Vorbereitung' : 'Auf diesem Computer'}{version && <><br />Version {version}</>}</small></nav>
    <main className="stage">{!lib.ready ? <div className="page" /> : at.edit ? (known ? <EveningEditor key={at.edit} id={at.edit} step={at.step} onClose={() => nav.go('mine')} onStart={id => void begin(id)} onOpen={(id, s) => nav.edit(id, s)} /> : <Mine nav={nav} />) : at.page === 'start' ? <Start nav={nav} u={u} /> : at.page === 'new' ? <Create nav={nav} /> : at.page === 'mine' ? <Mine nav={nav} /> : at.page === 'questions' ? <Library stock={at.sub === 'bestand'} setStock={on => void to(on ? 'questions/bestand' : 'questions')} /> : at.page === 'played' ? <Played tab={(['personen', 'gruppen'].includes(at.sub ?? '') ? at.sub : 'abende') as PTab} id={at.sub?.includes('@') ? at.sub : undefined} open={x => void to('played/' + x)} /> : <Settings u={u} onHelp={() => setHelp(true)} onOut={async () => { await adm('POST', '/logout'); onOut(); }} />}</main>
    {help && <Help online={online} onClose={() => setHelp(false)} />}<Toast msg={t.msg} close={t.close} /></div>;
}
