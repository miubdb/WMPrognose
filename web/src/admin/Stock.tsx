// Bestand: wie viele Fragen es je Spiel gibt, was davon schon gespielt ist und wo als Nächstes neue nötig sind.
import { useMemo, useState } from 'react';
import type { Mode } from '../../../shared/types';
import { signature } from '../../../shared/plan';
import { isOwn, useLib, type Q } from './lib';
import { GAME_LIST } from './QuestionEditor';
import { GameIcon, gameLabel, plural } from './ui';

export const GOAL = 40;
const MEDIA = /Bild|Ton|Datei|Szene|Foto|Audio|Karte fehlt/i;
export function stockOf(qs: Q[], m: Mode) {
  const all = qs.filter(q => q.mode === m && !q.archived), by = new Map<string, Q>(); for (const q of all) { const k = signature(q.task), o = by.get(k); if (!o || (!o.plays.length && q.plays.length) || (o.problems.length && !q.problems.length)) by.set(k, q); }
  const l = [...by.values()], real = l.filter(q => !q.task.practice), ok = real.filter(q => !q.problems.length), topics = new Map<string, number>(); for (const q of ok) topics.set(q.topic || 'ohne Thema', (topics.get(q.topic || 'ohne Thema') ?? 0) + 1);
  return { m, copies: all.length - l.length, n: ok.length, own: ok.filter(isOwn).length, probe: l.length - real.length, played: ok.filter(q => q.plays.some(p => !p.practice)).length, bad: real.length - ok.length, media: l.filter(q => q.problems.some(p => MEDIA.test(p))).length, tested: all.some(q => q.plays.length > 0), topics: [...topics].sort((a, b) => b[1] - a[1]) };
}
export function Stock({ open }: { open: (m: Mode, show?: 'todo') => void }) {
  const lib = useLib(), rows = useMemo(() => GAME_LIST.map(m => stockOf(lib.qs, m)).sort((a, b) => a.n - b.n), [lib.qs]), [sel, setSel] = useState<Mode | null>(null), sum = (f: (r: typeof rows[number]) => number) => rows.reduce((a, r) => a + f(r), 0), short = rows.filter(r => r.n < GOAL), never = rows.filter(r => !r.tested);
  return <><p>{plural(sum(r => r.n), 'spielbare Frage', 'spielbare Fragen')}, davon {sum(r => r.own)} eigene. {sum(r => r.played)} wurden schon gespielt, {sum(r => r.n - r.played)} noch nie.{sum(r => r.bad) > 0 && ` ${plural(sum(r => r.bad), 'Frage ist', 'Fragen sind')} unvollständig.`}</p>
    <p className="mut">Ziel je Spiel: {GOAL} bis 50 Fragen. {short.length ? `${plural(short.length, 'Spiel liegt', 'Spiele liegen')} darunter, am wenigsten haben ${short.slice(0, 3).map(r => `${gameLabel(r.m)} (${r.n})`).join(', ')}.` : 'Alle Spiele haben genug.'}{never.length > 0 && ` Noch nie an einem echten Abend gespielt: ${never.map(r => gameLabel(r.m)).join(', ')}.`}</p>
    <div className="tscroll"><table className="tab stock"><thead><tr><th>Spiel</th><th>Fragen</th><th className="num">eigene</th><th className="num">mitgeliefert</th><th className="num">gespielt</th><th className="num">ungespielt</th><th className="num">Proben</th><th className="num">unvollständig</th></tr></thead><tbody>{rows.map(r => [<tr key={r.m}><th scope="row"><button className="link" aria-expanded={sel === r.m} onClick={() => setSel(sel === r.m ? null : r.m)}><GameIcon mode={r.m} size={30} />{gameLabel(r.m)}</button></th><td><span className="goal" title={`${r.n} von ${GOAL}`}><i style={{ width: `${Math.min(100, r.n / GOAL * 100)}%` }} /></span><b>{r.n}</b><small>{r.n < GOAL ? `es fehlen ${GOAL - r.n}` : 'genug'}</small></td><td className="num">{r.own}</td><td className="num">{r.n - r.own}</td><td className="num">{r.played}</td><td className="num">{r.n - r.played}</td><td className="num">{r.probe}</td><td className="num">{r.bad ? <button className="link bad" onClick={() => open(r.m, 'todo')}>{r.bad}{r.media ? `, ${r.media} ohne Medien` : ''}</button> : 0}</td></tr>,
      sel === r.m && <tr key={r.m + 't'} className="sub"><td colSpan={8}><b>Themen:</b> {r.topics.map(([t, n]) => `${t} (${n})`).join(', ') || 'keine'}.{r.copies > 0 && ` Dazu ${plural(r.copies, 'inhaltsgleiche Kopie', 'inhaltsgleiche Kopien')}, hier nicht doppelt gezählt.`} <button className="link" onClick={() => open(r.m)}>Fragen ansehen</button></td></tr>])}</tbody></table></div>
    <p className="mut">Schwierigkeitsgrade sind bei den Fragen bisher nicht hinterlegt und fehlen deshalb hier. Gezählt wird ohne Archiv.</p></>;
}
