// Identität der Spiele: Name, Symbol, Farbstimmung, Hintergrundmuster und Kurzregeln (TV und Handys verwenden dieselbe Quelle).
import type { RoundView } from '../../../shared/types';

export interface GameMeta { name: string; tint: string; rules: string[]; tell: string }
export const META: Record<string, GameMeta> = {
  geo: { name: 'Wo zur Hölle?', tint: '#12384a', rules: ['Setz deinen Pin auf die Karte.', 'Bis zum Absenden darfst du ihn verschieben.', 'Je näher dran, desto mehr Punkte.'], tell: 'Setz deinen Pin auf die Karte.' },
  match: { name: 'Matchmaker', tint: '#3d1d4c', rules: ['Sechs links, sechs rechts.', 'Verbinde, was zusammengehört.', 'Punkte gibt es für jedes Paar. Alles richtig? Dann gibt es Bonus für Tempo.'], tell: 'Verbinde, was zusammengehört.' },
  rank: { name: 'Sortier’s!', tint: '#1c2f58', rules: ['Fünf Karten liegen durcheinander.', 'Bring sie in die richtige Reihenfolge.', 'Jeder richtige Platz zählt. Alles richtig? Dann gibt es Bonus für Tempo.'], tell: 'Bring die Karten in die richtige Reihenfolge.' },
  unique: { name: 'Einzigartig', tint: '#4a3310', rules: ['Nenne eine richtige Antwort.', 'Punkte gibt es nur, wenn kein anderer sie nennt.', 'Doppelt oder falsch: leer ausgegangen.'], tell: 'Nenne eine richtige Antwort, auf die sonst keiner kommt.' },
  glitch: { name: 'Glitch', tint: '#123f3b', rules: ['Merk dir das Bild ganz genau.', 'Dann verändert sich etwas.', 'Tippe am Handy auf die Stelle.'], tell: 'Merk dir das Bild auf dem Fernseher.' },
  estimate: { name: 'Setz auf mich', tint: '#4b2416', rules: ['Schätze geheim eine Zahl.', 'Danach siehst du alle Tipps.', 'Setz Punkte auf den, dem du vertraust.'], tell: 'Schätze eine Zahl. Danach setzt du auf den besten Tipp.' },
  link: { name: 'Die Verbindung', tint: '#2a1f5c', rules: ['Vier Hinweise führen zu einer Lösung.', 'Je früher du sie nennst, desto mehr Punkte.', 'Du hast nur einen Versuch.'], tell: 'Vier Hinweise, eine Lösung. Je früher, desto besser.' },
  bluff: { name: 'Lügen haben kurze Beine', tint: '#4a1730', rules: ['Erfinde eine falsche Antwort, die echt klingt.', 'Danach stehen alle Antworten da. Wähle die echte.', 'Falsch gewählt? Das kostet nichts.'], tell: 'Erfinde eine Antwort, auf die die anderen hereinfallen.' },
  corridor: { name: 'Schätzkorridor', tint: '#143a55', rules: ['Gib einen Bereich an, in dem die Lösung liegt.', 'Je enger, desto mehr Punkte.', 'Liegt sie daneben, gibt es nichts.'], tell: 'Gib einen Bereich an. Je enger, desto besser.' },
  twist: { name: 'Verdrehte Welt', tint: '#41205f', rules: ['Ein bekannter Titel steht auf dem Kopf.', 'Finde das Original.', 'Je schneller, desto mehr Punkte.'], tell: 'Finde das Original zum verdrehten Titel.' },
  pixel: { name: 'Pixelpanik', tint: '#1b3a2a', rules: ['Ein Bild wird Stufe für Stufe schärfer.', 'Erkenne, was es zeigt.', 'Je früher, desto mehr Punkte.'], tell: 'Erkenne das Bild auf dem Fernseher.' },
  duel: { name: 'Duell der Deppen', tint: '#4d1a1f', rules: ['Zwei treten in drei Fragen gegeneinander an.', 'Alle anderen tippen auf den Sieger.', '250 Punkte für den Sieg, 100 für den Tipp.'], tell: 'Zwei duellieren sich, der Rest tippt auf den Sieger.' },
  arena: { name: 'Die Arena', tint: '#4a2c0f', rules: ['Alle beantworten dieselbe Frage.', 'Wer falsch liegt, fliegt raus.', 'Wer alle drei übersteht, holt den Bonus.'], tell: 'Drei Fragen. Wer falsch liegt, ist raus.' },
  sound: { name: 'Tonspur', tint: '#0f3b57', rules: ['Hör genau hin.', 'Erkenne das Geräusch.', 'Beim ersten Hören gibt es am meisten.'], tell: 'Hör auf den Fernseher und erkenne das Geräusch.' },
  timeline: { name: 'Zeitsprung', tint: '#33285a', rules: ['Vier Ereignisse stehen fest.', 'Wo gehört das gesuchte hin?', 'Direkt daneben gibt es noch einen Trostpreis.'], tell: 'Ordne das Ereignis auf der Zeitleiste ein.' },
  panic: { name: 'Panik', tint: '#55161a', rules: ['Jeder kennt nur einen Teil der Hinweise.', 'Sprecht euch laut ab.', 'Einer von euch gibt den Code ein.'], tell: 'Sprecht euch ab und knackt gemeinsam den Code.' },
  impostor: { name: 'Hochstapler', tint: '#25304f', rules: ['Alle kennen ein geheimes Wort, nur einer nicht.', 'Jeder gibt einen Hinweis.', 'Enttarnt den Hochstapler!'], tell: 'Einer kennt das Wort nicht. Gib einen Hinweis.' },
  hilo: { name: 'Higher or Lower', tint: '#174040', rules: ['Ist das Nächste höher oder niedriger?', 'Alle tippen gleichzeitig.', '100 Punkte für jede richtige Karte.'], tell: 'Höher oder niedriger?' },
  lineup: { name: 'Aus der Reihe', tint: '#1d3560', rules: ['Such dir reihum eine Karte aus und ordne sie ein.', 'Richtig: Die Karte bleibt liegen.', 'Falsch: Ein Leben weg, die Karte geht zurück in die Auswahl.'], tell: 'Such dir eine Karte aus und ordne sie ein.' },
  vote: { name: 'Konsens', tint: '#4a2a52', rules: ['Wer von euch passt am besten?', 'Wählt geheim, auch euch selbst.', 'Punkte für alle, die mit der Mehrheit tippen.'], tell: 'Wähle geheim eine Person.' },
  codebreak: { name: 'Codebreak', tint: '#1f3550', rules: ['Knack das Rätsel.', 'Hinweise helfen, kosten aber Punkte.', 'Du hast drei Versuche.'], tell: 'Knack das Rätsel. Hinweise kosten Punkte.' },
};
const PLACE = ['Reihum legt jeder eine Karte an die richtige Stelle.', '100 Punkte, wenn sie passt.', 'Nach zwei Fehlern bist du raus.'];
type R = Pick<RoundView, 'mode' | 'data' | 'buzzer' | 'facts'> & { title?: string };
export const gameName = (r: R) => (r.mode === 'vote' && r.title && r.title !== 'Vorschau-Kategorie' ? r.title : r.mode === 'rank' && r.data?.variant === 'sequence' ? 'Blind Rank' : META[r.mode]?.name ?? r.mode);
export const nameOf = (mode: string) => META[mode]?.name ?? mode;
export function rulesOf(r: R): string[] {
  const m = META[r.mode] ?? META.link, f = r.facts;
  if (f) switch (r.mode) {
    case 'bluff': return [m.rules[0], m.rules[1], `${f.points} Punkte für die echte Antwort. ${f.fool} Punkte für jeden, der auf deine Lüge hereinfällt.`, `Schreibst du gleich zu Beginn die echte Antwort, bekommst du die ${f.points} Punkte dafür, aber nur einmal.`, m.rules[2]];
    case 'lineup': return [m.rules[0], `Richtig: Die Karte bleibt liegen, ${f.points} Punkte für dich.`, m.rules[2], `${f.lives === 2 ? 'Zwei' : f.lives} Leben verloren? Dann bist du raus. Deine Punkte behältst du.`, ...(f.bonus ? [`Bis zum Schluss dabei: ${f.bonus} Punkte extra.`] : [])];
    case 'estimate': if (f.allIn) return ['Gib zuerst deine Schätzung ab. Danach siehst du die Schätzungen aller Mitspieler.', `Die beste Schätzung bringt ${f.points} Punkte.`, 'Du kannst freiwillig Punkte darauf setzen, welche Schätzung am nächsten an der Lösung liegt: auf dich selbst oder auf andere.', `Du musst überhaupt nichts setzen.${f.cap ? ` Höchstens ${f.cap} % deiner Punkte sind erlaubt.` : ''}`, 'Gewonnen: Dein Einsatz kommt als Gewinn dazu. Verloren: Dein Einsatz ist weg.', 'Beispiel: Du hast 1.000 Punkte und setzt 200. Liegst du richtig, hast du 1.200. Liegst du falsch, hast du 800.']; break;
    case 'vote': return ['Wer kennt die Gruppe am besten? Stimmt geheim für eine Person.', `Wählbar sind alle${f.host ? `, auch du selbst und ${f.host}` : ', auch du selbst'}.`, ...(f.host ? [`${f.host} moderiert und stimmt nicht mit ab.`] : []), `${f.points} Punkte für alle, die die meistgewählte Person gewählt haben.`, ...(f.clear ? ['Gleichstand auf Platz eins? Dann gibt es keine Punkte.'] : [])];
  }
  if (r.mode === 'hilo' && r.data?.variant === 'place') return PLACE;
  if (r.buzzer?.on) return [m.rules[0], 'Wer es weiß, buzzert und antwortet laut.', m.rules[r.mode === 'link' ? 1 : 2]];
  return m.rules;
}
/** Großflächiges, sehr leises Hintergrundmuster – je Spiel eigen. */
export function Motif({ k }: { k?: string }) {
  const a = (n: number) => Array.from({ length: n }, (_, i) => i);
  const g = (() => { switch (k) {
    case 'geo': return <>{a(7).map(i => <ellipse key={i} cx="960" cy="620" rx={140 + i * 170} ry="760" />)}{a(6).map(i => <path key={'h' + i} d={`M0 ${140 + i * 180}q960 ${-90 + i * 36} 1920 0`} />)}</>;
    case 'match': return a(9).map(i => <path key={i} d={`M-20 ${60 + i * 130}C700 ${60 + i * 130} 1200 ${(i * 370) % 1080} 1940 ${(i * 370) % 1080}`} />);
    case 'lineup': case 'rank': return a(8).map(i => <path key={i} d={`M0 ${100 + i * 130}h${1900 - i * 230}`} strokeWidth="26" />);
    case 'unique': return a(11).map(i => <path key={i} d={`M${(i * 397) % 1900} ${(i * 251) % 1000}l22 58 62 4-48 40 16 62-52-34-52 34 16-62-48-40 62-4z`} />);
    case 'glitch': return a(18).map(i => <path key={i} d={`M${(i * 313) % 1500} ${30 + i * 60}h${180 + (i * 97) % 500}`} strokeWidth={i % 3 ? 6 : 26} />);
    case 'estimate': case 'duel': return a(9).map(i => <circle key={i} cx={k === 'duel' ? (i % 2 ? 0 : 1920) : 960} cy="540" r={120 + i * 130} />);
    case 'link': return a(6).map(i => <rect key={i} x={-120 + i * 380} y={120 + (i % 2) * 150} width="470" height="210" rx="105" transform={`rotate(${i % 2 ? 24 : -24} ${115 + i * 380} ${225 + (i % 2) * 150})`} />);
    case 'bluff': return a(8).map(i => <path key={i} d={`M${(i * 270) - 40} ${(i % 3) * 330 + 60}q120 50 240 0q10 170-120 210q-130-40-120-210z`} />);
    case 'corridor': return a(8).map(i => <path key={i} d={`M${120 + i * 100} 0v1080M${1800 - i * 100} 0v1080`} />);
    case 'twist': return a(7).map(i => <path key={i} d={`M960 540m${-90 - i * 130} 0a${90 + i * 130} ${90 + i * 130} 0 0 1 ${180 + i * 260} 0`} transform={`rotate(${i * 51} 960 540)`} />);
    case 'pixel': return a(46).map(i => <rect key={i} x={(i * 7 % 16) * 120} y={(i * 5 % 9) * 120} width="120" height="120" fill={i % 3 ? 'none' : 'currentColor'} />);
    case 'arena': return a(8).map(i => <ellipse key={i} cx="960" cy="760" rx={260 + i * 150} ry={90 + i * 80} />);
    case 'sound': return a(32).map(i => <path key={i} d={`M${30 + i * 60} ${540 - 60 - (i * 83 % 340)}V${540 + 60 + (i * 83 % 340)}`} strokeWidth="22" />);
    case 'timeline': return a(33).map(i => <path key={i} d={`M${i * 60} 0v${i % 4 ? 70 : 190}M${i * 60} 1080v${i % 4 ? -70 : -190}`} />);
    case 'panic': return a(16).map(i => <path key={i} d={`M${-300 + i * 160} 1080l420-1080`} strokeWidth="46" />);
    case 'impostor': return a(6).map(i => <g key={i} transform={`translate(${60 + i * 330} ${i % 2 ? 560 : 120})`}><circle cx="70" cy="70" r="66" /><circle cx="230" cy="70" r="66" /><path d="M136 60q14-12 28 0" /></g>);
    case 'hilo': return a(16).map(i => <path key={i} d={`M${60 + i * 122} 1080V${900 - Math.abs(8 - i) * 70}`} strokeWidth="20" />);
    case 'vote': return a(24).map(i => <circle key={i} cx={(i % 8) * 260 + 60} cy={Math.floor(i / 8) * 360 + 160} r="78" />);
    default: return a(6).map(i => <circle key={i} cx="960" cy="1080" r={(i + 1) * 190} />);
  } })();
  return <div className="motif"><svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" strokeWidth="5">{g}</svg></div>;
}
