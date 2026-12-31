// Bildfolgen für die TV-Prüfung: jede Spielart mit echter Engine, 2/4/7 Spielern, normalen und extrem langen Texten.
import { buildPreview } from '../../server/preview';
import { Engine } from '../../server/engine';
import { BOOK, EXTRA_SHOWS, SEED_SHOW } from '../../content';
import { SCENES } from '../../shared/scenes';
import type { TaskDef, View } from '../../shared/types';

export interface Frame { id: string; view: View; player?: View }
const NAMES = { kurz: ['Anna', 'Ben', 'Cem', 'Dana', 'Eva', 'Finn', 'Gül'], lang: ['Maximilian-Wim', 'Wilhelmina M.', 'Christopher W', 'Annemarie WWW', 'Bartholomäus', 'Schwiegermama', 'Kommissar Mww'] };
const LQ = 'Welche außergewöhnliche Persönlichkeit wurde trotz heftigster Widerstände innerhalb kürzester Zeit zur Ehrenbürgermeisterin von Garmisch-Partenkirchen ernannt?';
const LA = 'Die Donaudampfschifffahrtsgesellschaft von 1829', LO = 'Rindfleischetikettierungsüberwachungsgesetz', LE = 'Das war in Wirklichkeit eine lange Geschichte: Zuerst wollte niemand daran glauben, dann kam alles ganz anders, und am Ende stand trotzdem ein Ergebnis fest, das bis heute in jedem Lexikon nachgeschlagen werden kann.';
const pix = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
function long(t: any): any {
  const x = JSON.parse(JSON.stringify(t)); if ('prompt' in x) x.prompt = LQ.slice(0, 160); x.explain = LE;
  if (t.mode === 'link') { x.clues = ['Dieses Ding wurde ursprünglich für einen völlig anderen Zweck erfunden', 'Es passt in keine Hosentasche, wird aber überallhin mitgenommen', 'Ohne Strom funktioniert es erstaunlich gut', 'Du hast es heute garantiert schon benutzt']; x.answer = LA; }
  if (['twist', 'pixel', 'sound'].includes(t.mode)) x.answer = LA; if (t.mode === 'twist') x.twisted = 'Der bitterarme Hofnarr verlässt fluchend das Untergeschoss'; if (t.mode === 'sound') x.hint = 'Du hörst es vor allem morgens, wenn draußen noch alles dunkel ist';
  if (t.mode === 'rank') x.items = x.items.map((i: any, n: number) => ({ ...i, text: ['Rindfleischetikett', 'Vereinigte Arabische Emirate', 'Garmisch-Partenkirchen', 'Bosnien und Herzegowina', 'Papua-Neuguinea'][n], value: ['12.345.678 Einwohner', '9.876.543 Einwohner', '1.234.567 Einwohner', '987.654 Einwohner', '27.194 Einwohner'][n] }));
  if (t.mode === 'match') x.pairs = x.pairs.map((_: any, n: number) => ({ left: LO.slice(0, 26) + ' ' + n, right: 'Verwaltungsgerichtshof Mannheim ' + n }));
  if (t.mode === 'duel' || t.mode === 'arena') x.questions = x.questions.map((q: any, n: number) => ({ ...q, q: LQ.slice(0, 120) + n, options: [LO, 'Garmisch-Partenkirchen', 'Der Oberbürgermeister von Wanne-Eickel', 'Keines davon ' + n] }));
  if (t.mode === 'timeline') x.anchors = x.anchors.map((a: any, n: number) => ({ ...a, label: ['Eröffnung des Nord-Ostsee-Kanals in Brunsbüttel', 'Erstflug der Concorde in Toulouse', 'Wiedervereinigung Deutschlands', 'Erstes iPhone wird vorgestellt'][n] }));
  if (t.mode === 'unique') x.valid = x.valid.map((v: any, n: number) => (n < 2 ? { ...v, name: [LA, LO][n] } : v));
  if (t.mode === 'impostor') { x.word = 'Straßenbahnhaltestelle'; x.prompt = 'Dinge, die man auf einem Campingplatz findet'; }
  if (t.mode === 'panic') { x.clues = x.clues.map((c: string, n: number) => (n % 2 ? c : 'Die gesuchte Ziffer ist größer als die Anzahl der Beine einer gewöhnlichen Hauskatze')); }
  if (t.mode === 'hilo') { x.items = x.items.map((i: any, n: number) => ({ ...i, name: ['Rindfleischetikett', 'Vereinigte Arabische Emirate', 'Garmisch-Partenkirchen', 'Bosnien und Herzegowina', 'Papua-Neuguinea'][n % 5] + ' ' + n, value: i.value * 10007 })); x.unit = 'Quadratkilometer'; }
  if (t.mode === 'estimate' || t.mode === 'corridor') { x.answer = 123456789; x.unit = 'Quadratkilometer'; }
  return x;
}
const HI = (variant: 'compare' | 'place', n: number, img = false): any => ({ mode: 'hilo', prompt: 'Wie hoch ist das Bauwerk?', variant, unit: 'm', items: [['Eiffelturm', 330], ['Kölner Dom', 157], ['Fernsehturm', 368], ['Big Ben', 96], ['Burj Khalifa', 828], ['Pisa', 56], ['Freiheitsstatue', 93], ['Empire State', 443], ['Riesenrad', 65], ['Holstentor', 28], ['CN Tower', 553], ['Olympiaturm', 291]].slice(0, n).map(([name, value]) => ({ name, value, ...(img ? { image: pix } : {}) })), seconds: 20, points: 100, explain: 'Alle Höhen mit Antenne gemessen.', lowLabel: 'niedriger', highLabel: 'höher' });

export function frames(): Frame[] {
  const out: Frame[] = [], pool = [...BOOK.tiles.flatMap(t => t.tasks), ...[SEED_SHOW, ...EXTRA_SHOWS].flatMap((x: any) => x.pool.map((q: any) => q.task))] as TaskDef[], pick = new Map<string, TaskDef>();
  for (const t of pool) { const k = t.mode + ((t as any).variant ?? '') + ((t as any).sort ? 's' : ''); if (!pick.has(k) && !(t as any).practice) pick.set(k, t); }
  pick.set('hiloC', HI('compare', 5)); pick.set('hiloP', HI('place', 12)); pick.set('hiloI', HI('place', 7, true)); pick.set('hiloCI', HI('compare', 4, true));
  const big = (v: View) => { v.players.forEach((p, i) => { if (p.score !== null) p.score = [12450, 9875, 101200, 8, 23650, 11111, 7480][i]; }); v.room.reduced = true; return v; };
  for (const [k, t] of pick) for (const n of [2, 4, 7]) for (const kind of ['kurz', 'lang'] as const) for (const bz of ['link', 'pixel', 'twist', 'sound'].includes(t.mode) ? [false, true] : [false]) {
    const r = buildPreview(kind === 'lang' ? long(t) : t, SCENES, bz ? { buzzer: { on: true, wrong: 'open', minus: 0, answerSeconds: 10 } } : {}, NAMES[kind].slice(0, n));
    if (!r.ok) { console.log('ÜBERSPRUNGEN', k, kind, r.problems.join('; ')); continue; }
    r.frames.forEach((f, i) => out.push({ id: `${k}${bz ? '-buzzer' : ''}/${n}/${kind}/${i}-${f.label.replace(/[^\wäöüß]+/gi, '_').slice(0, 24)}`, view: kind === 'lang' ? big(f.tv) : (f.tv.room.reduced = true, f.tv), player: f.player }));
  }
  // Rahmenansichten: Lobby, Vorstellung, Spielwand, Zwischenstand, Siegerehrung, Teams
  for (const n of [0, 2, 4, 7, 8]) for (const teams of n >= 4 ? [0, 2, 3] : [0]) {
    const eng = new Engine(BOOK), { room } = eng.newRoom('K7QM', 1e12, 'x', 'show', { format: 'wall', teams }); let now = 1e12; const nm = [...NAMES.lang, 'Uropa Gottlieb'];
    for (let i = 0; i < n; i++) eng.join(room, nm[i], { face: i % 8, skin: i % 6, hair: i, hairColor: i % 8, hat: i % 6, shirt: i % 5, shirtColor: i, acc: i % 7, bg: 0 }, now);
    const host = (a: any) => eng.act(room, { role: 'host' }, '', a, now), snap = (id: string) => { const v = JSON.parse(JSON.stringify(eng.buildView(room, { role: 'tv' }, now))) as View; v.room.reduced = true; v.players.forEach(p => { p.connected = true; }); out.push({ id: `rahmen${teams ? 't' + teams : ''}/${n}/${id}`, view: v }); };
    snap('lobby'); if (!n) continue; host({ k: 'h.startShow' }); snap('vorstellung'); host({ k: 'h.introDone' }); room.players.forEach((p, i) => host({ k: 'h.adjust', pid: p.id, delta: [1850, 1200, 1999, 40, 1500, 1111, 748, 5][i], note: '' })); snap('wand');
    room.phase = 'scoreboard'; room.scoreboard = { title: 'Zwischenstand', reason: 'Runde 3', prev: Object.fromEntries(room.players.map((p, i) => [p.id, i * 150])) } as any; snap('zwischenstand');
    room.phase = 'ceremony'; for (let s = 0; s < eng.ceremonySteps(room); s++) { room.ceremonyStep = s; snap('sieger' + s); }
  }
  return out;
}
