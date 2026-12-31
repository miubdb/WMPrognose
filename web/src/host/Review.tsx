// Freie Antworten prüfen (Einzigartig, Die Verbindung): offene zuerst, alles nachträglich korrigierbar.
import { useState } from 'react';
import type { Action, RoundView, View } from '../../../shared/types';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

export function Review({ view, round, run }: { view: View; round: RoundView; run: (a: Action) => Promise<boolean> }) {
  const groups: any[] = round.data.groups ?? [], valid: string[] = round.data.validNames ?? [], [more, setMore] = useState<string | null>(null);
  const rows = groups.flatMap(g => (g.members as string[]).map(pid => ({ pid, g, raw: g.raw?.[pid] ?? g.label, manual: g.manual?.includes(pid), auto: g.auto?.includes(pid) }))).sort((a, b) => Number(b.g.state === 'unknown') - Number(a.g.state === 'unknown'));
  const dec = async (pid: string, decision: any) => { if (await run({ k: 'h.review', groupKey: 'a:' + pid, decision })) setMore(null); };
  if (!rows.length) return <p className="h-cnt">Niemand hat etwas abgegeben.</p>;
  return <div className="h-rev">{rows.map(({ pid, g, raw, manual, auto }) => { const p = view.players.find(x => x.id === pid); return <div key={pid} className={g.state}>
    <div className="h-ra">{p && <Avatar a={p.avatar} size={40} />}<span><small>{p?.name}</small><b>{raw}</b>{(auto || (g.state === 'valid' && g.label !== raw)) && <small>zählt als „{g.label}“</small>}{g.members.length > 1 && <small className="h-dup">doppelt mit {g.members.filter((x: string) => x !== pid).map((x: string) => view.players.find(q => q.id === x)?.name).join(', ')}</small>}</span></div>
    <div className="h-rb"><button type="button" aria-label={`${p?.name}: falsch`} aria-pressed={g.state === 'invalid'} onClick={() => dec(pid, 'invalid')}><Icon n="x" /></button><button type="button" aria-label={`${p?.name}: richtig`} aria-pressed={g.state === 'valid'} onClick={() => { if (!String(g.key).startsWith('s:')) void dec(pid, 'valid'); }}><Icon n="check" /></button><button type="button" aria-label="Weitere Möglichkeiten" aria-expanded={more === pid} onClick={() => setMore(more === pid ? null : pid)}><Icon n="more" /></button></div>
    {more === pid && <div className="h-rm"><select className="p-in" value="" aria-label="Gleichsetzen mit" onChange={e => { const v = e.target.value; if (v) void dec(pid, v.startsWith('n:') ? { mapTo: v.slice(2) } : { sameAs: v.slice(2) }); }}><option value="">Ist dasselbe wie …</option>{rows.filter(o => o.pid !== pid).map(o => <option key={o.pid} value={'p:' + o.pid}>{view.players.find(x => x.id === o.pid)?.name}: {o.raw}</option>)}{valid.map(v => <option key={v} value={'n:' + v}>{v}</option>)}</select>{round.mode === 'unique' && g.members.length > 1 && <button type="button" className="h-sm" onClick={() => dec(pid, 'split')}><Icon n="users" /><span>Trennen: zählt für sich allein</span></button>}{manual && <button type="button" className="h-sm" onClick={() => dec(pid, 'auto')}><Icon n="undo" /><span>Automatik entscheiden lassen</span></button>}</div>}</div>; })}</div>;
}
