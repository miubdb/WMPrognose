import React, { useState } from 'react';
import { Brand } from './ui/Brand';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Play } from './phone/Play';
import './tv/tv.css';
import { Tv, TvSetupPage } from './tv/Tv';
import { Host } from './host/Host';
import { Admin } from './admin/Admin';
import './admin/admin.css';

function Landing() {
  const [code, setCode] = useState(''), c = code.trim().toUpperCase(), ok = c.length >= 4;
  return <div className="ad gate land"><main><div className="blogo"><Brand /></div>
    <section><h1>Mitspielen</h1><form onSubmit={e => { e.preventDefault(); if (ok) location.href = '/play/' + c; }}><label className="field"><span>Code vom Fernseher</span><input className="code" value={code} maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={e => setCode(e.target.value.toUpperCase())} /></label><button className="btn primary huge" disabled={!ok}>Mitspielen</button></form></section>
    <nav><a className="btn" href="/admin">Spieleabend vorbereiten und starten</a><a className="btn plain" href="/host">Als Showmaster</a><a className="btn plain" href="/tv">Fernseher einrichten</a></nav></main></div>;
}

function App() {
  const parts = location.pathname.split('/').filter(Boolean);
  const code = (parts[1] ?? '').toUpperCase();
  if (parts[0] === 'play' && code) return <Play code={code} />;
  if (parts[0] === 'tv') return code ? <Tv code={code} /> : <TvSetupPage />;
  if (parts[0] === 'host') return <Host code={code || undefined} />;
  if (parts[0] === 'admin') return <Admin />;
  return <Landing />;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
