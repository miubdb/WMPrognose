// Fragenvorrat ohne eigenen Spieleabend: Futter für Schnellstart und Bibliothek. Wird nur ergänzt, nie überschrieben.
import type { TaskDef } from '../shared/types';
import type { SeedShow } from '../server/content';
import type { PoolQuestion } from './show';

type Card = [name: string, value: number];
const hilo = (id: string, topic: string, variant: 'compare' | 'place', prompt: string, unit: string, cards: Card[], explain: string, x: { asof?: string; lowLabel?: string; highLabel?: string; practice?: boolean } = {}): PoolQuestion =>
  ({ id, topic, task: { mode: 'hilo', variant, prompt, unit, items: cards.map(([name, value]) => ({ name, value })), seconds: 20, points: 100, explain, ...x } as TaskDef });

/** Quellen (abgerufen am 31.12.2026) stehen in docs/HIGHER-OR-LOWER.md. */
export const HILO_POOL: PoolQuestion[] = [
  hilo('hl-probe', 'Tiere', 'compare', 'Wer hat mehr Beine?', 'Beine', [['Hund', 4], ['Biene', 6], ['Huhn', 2], ['Spinne', 8]], 'Spinnen haben acht Beine und sind deshalb keine Insekten.', { practice: true, lowLabel: 'weniger', highLabel: 'mehr' }),
  hilo('hl-bauwerke', 'Bauwerke', 'compare', 'Welches Bauwerk ist höher?', 'm', [['Eiffelturm', 330], ['Kölner Dom', 157], ['Berliner Fernsehturm', 368], ['Freiheitsstatue mit Sockel', 93], ['Shanghai Tower', 632], ['Big Ben', 96], ['Burj Khalifa', 828], ['Schiefer Turm von Pisa', 56]], 'Der Burj Khalifa ist höher als der Eiffelturm, der Berliner Fernsehturm und Big Ben übereinander.', { lowLabel: 'niedriger', highLabel: 'höher' }),
  hilo('hl-planeten', 'Weltall', 'compare', 'Was hat den größeren Durchmesser?', 'km', [['Erde', 12756], ['Mond', 3475], ['Neptun', 49528], ['Mars', 6792], ['Saturn', 120536], ['Uranus', 51118], ['Jupiter', 142984], ['Merkur', 4879]], 'Nebeneinander passen gut elf Erden in den Jupiter.', { asof: 'Durchmesser am Äquator, NASA', lowLabel: 'kleiner', highLabel: 'größer' }),
  hilo('hl-laender', 'Deutschland', 'compare', 'Welches Bundesland ist größer?', 'km²', [['Hessen', 21116], ['Schleswig-Holstein', 15804], ['Nordrhein-Westfalen', 34113], ['Brandenburg', 29654], ['Bayern', 70542], ['Saarland', 2572], ['Berlin', 891], ['Baden-Württemberg', 35748]], 'Das Saarland passt mehr als 27-mal in die Fläche von Bayern.', { lowLabel: 'kleiner', highLabel: 'größer' }),
  hilo('hl-einwohner', 'Länder', 'compare', 'Wo leben mehr Menschen?', 'Mio.', [['Japan', 124.4], ['Deutschland', 84.5], ['Nigeria', 227.9], ['Mexiko', 129.7], ['Indien', 1438.1], ['USA', 343.5], ['Island', 0.4], ['Brasilien', 211.1]], 'In Nigeria leben mehr Menschen als in Deutschland und Japan zusammen.', { asof: 'Schätzung der UN für 2023', lowLabel: 'weniger', highLabel: 'mehr' }),
  hilo('hl-dfb', 'Fußball', 'compare', 'Wer hat mehr Länderspiele für Deutschland?', 'Länderspiele', [['Michael Ballack', 98], ['Philipp Lahm', 113], ['Franz Beckenbauer', 103], ['Lukas Podolski', 130], ['Gerd Müller', 62], ['Miroslav Klose', 137], ['Bastian Schweinsteiger', 121], ['Lothar Matthäus', 150]], 'Gerd Müller schoss in seinen 62 Länderspielen 68 Tore.', { asof: 'alle Karrieren beendet', lowLabel: 'weniger', highLabel: 'mehr' }),
  hilo('hl-berge', 'Geografie', 'place', 'Wie hoch ist der Berg?', 'm', [['Zugspitze', 2962], ['Mount Everest', 8849], ['Kilimandscharo', 5895], ['Brocken', 1141], ['Fuji', 3776], ['Aconcagua', 6961], ['Großglockner', 3798], ['Denali', 6190], ['Teide', 3715], ['Elbrus', 5642]], 'Teide, Fuji und Großglockner trennen nicht einmal 100 Höhenmeter.', { lowLabel: 'am niedrigsten', highLabel: 'am höchsten' }),
  hilo('hl-marken', 'Marken', 'place', 'Welche Marke gab es zuerst?', '', [['LEGO', 1932], ['Netflix', 1997], ['Nintendo', 1889], ['adidas', 1949], ['Google', 1998], ['Haribo', 1920], ['Apple', 1976], ['IKEA', 1943], ['Coca-Cola', 1886], ['McDonald’s', 1940]], 'Nintendo stellte ab 1889 Spielkarten her, fast hundert Jahre vor Super Mario.', { asof: 'McDonald’s: erstes Restaurant 1940', lowLabel: 'am ältesten', highLabel: 'am jüngsten' }),
  hilo('hl-filme', 'Film', 'place', 'Wann kam der Film in die Kinos?', '', [['Titanic', 1997], ['Der weiße Hai', 1975], ['Avatar', 2009], ['Zurück in die Zukunft', 1985], ['Barbie', 2023], ['Der König der Löwen', 1994], ['E.T.', 1982], ['Matrix', 1999], ['Psycho', 1960], ['Die Eiskönigin', 2013]], 'Zwischen Titanic und Avatar liegen zwölf Jahre. Beide sind von James Cameron.', { asof: 'Jahr der Erstveröffentlichung, Zeichentrick-Original beim König der Löwen', lowLabel: 'am ältesten', highLabel: 'am neuesten' }),
];

const lineup = (id: string, topic: string, prompt: string, cards: Card[], x: Record<string, unknown> = {}): PoolQuestion => ({ id, topic, task: { mode: 'lineup', variant: 'line', place: 'exact', prompt, unit: '', items: cards.map(([name, value]) => ({ name, value })), start: Math.floor(cards.length / 2), lives: 2, seconds: 45, points: 100, bonus: 100, explain: '', ...x } as TaskDef });
/** Aus der Reihe: feststehende Jahreszahlen und Ränge, die nicht veralten. */
export const LINEUP_POOL: PoolQuestion[] = [
  lineup('lu-filme', 'Filme', 'Wann kamen diese Filme heraus?', [['Der weiße Hai', 1975], ['Krieg der Sterne', 1977], ['E.T.', 1982], ['Zurück in die Zukunft', 1985], ['Dirty Dancing', 1987], ['Kevin – Allein zu Haus', 1990], ['Jurassic Park', 1993], ['Titanic', 1997], ['Matrix', 1999], ['Avatar', 2009], ['Inception', 2010], ['Barbie', 2023]], { asof: 'Jahr der ersten Veröffentlichung', lowLabel: 'früher', highLabel: 'später' }),
  lineup('lu-geschichte', 'Geschichte', 'Wann ist das passiert?', [['Kolumbus erreicht Amerika', 1492], ['Beginn der Französischen Revolution', 1789], ['Untergang der Titanic', 1912], ['Beginn des Ersten Weltkriegs', 1914], ['Gründung der Bundesrepublik', 1949], ['Wunder von Bern', 1954], ['Erste Mondlandung', 1969], ['Unglück von Tschernobyl', 1986], ['Fall der Berliner Mauer', 1989], ['Euro als Bargeld', 2002], ['Start von Facebook', 2004], ['Erstes iPhone', 2007]], { lowLabel: 'früher', highLabel: 'später' }),
  lineup('lu-wm', 'Fußball', 'Wann war die Fußball-WM der Männer in diesem Land?', [['Uruguay', 1930], ['Schweiz', 1954], ['Schweden', 1958], ['Chile', 1962], ['England', 1966], ['Argentinien', 1978], ['Spanien', 1982], ['USA', 1994], ['Südafrika', 2010], ['Russland', 2018], ['Katar', 2022]], { lowLabel: 'früher', highLabel: 'später' }),
  lineup('lu-planeten', 'Weltall', 'Der wievielte Planet von der Sonne aus?', [['Merkur', 1], ['Venus', 2], ['Erde', 3], ['Mars', 4], ['Jupiter', 5], ['Saturn', 6], ['Uranus', 7], ['Neptun', 8]], { variant: 'rank', start: 2 }),
  lineup('lu-laender', 'Deutschland', 'Die Bundesländer nach Fläche, das größte auf Platz 1', ['Bayern', 'Niedersachsen', 'Baden-Württemberg', 'Nordrhein-Westfalen', 'Brandenburg', 'Mecklenburg-Vorpommern', 'Hessen', 'Sachsen-Anhalt', 'Rheinland-Pfalz', 'Sachsen', 'Thüringen', 'Schleswig-Holstein', 'Saarland', 'Berlin', 'Hamburg', 'Bremen'].map((n, i): Card => [n, i + 1]), { variant: 'rank', place: 'between', start: 6 }),
];

/** Allgemeine „Wer von uns“-Fragen, damit ein Finale auch ohne Fußballrunde passt. */
export const VOTE_POOL: PoolQuestion[] = ['Wer von uns würde bei einer Zombie-Apokalypse am längsten durchhalten?', 'Wer von uns braucht im Restaurant am längsten zum Bestellen?', 'Wer von uns würde als Erster ins Dschungelcamp gehen?', 'Wer von uns verläuft sich trotz Navi?', 'Wer von uns singt am lautesten mit, ohne den Text zu kennen?', 'Wer von uns hat die meisten ungelesenen Nachrichten?']
  .map((prompt, i) => ({ id: 'wvu-' + (i + 1), topic: 'Gruppenfrage', task: { mode: 'vote', prompt, seconds: 45, points: 100, explain: '' } as TaskDef }));

/** Ältere Fassungen und Insider-Fragen, die nicht in den Vorrat gehören. */
const OUT = /^(s5-kk-|b42-kk-|b4[23]-rank-t05$|b42-unique-p20$|v2-einzigartig-2$)/;
/** Alle geprüften Fragen, die nicht schon in einem Standardabend stecken; Proben werden nur für Spiele ohne eigene Probe gebraucht. */
export function libraryOf(all: PoolQuestion[], standard: SeedShow[], same: (t: TaskDef) => string): PoolQuestion[] {
  const ids = new Set<string>(), sig = new Set<string>(); for (const q of standard.flatMap(s => s.pool)) { ids.add(q.id); sig.add(same(q.task)); }
  return [...all, ...HILO_POOL, ...LINEUP_POOL, ...VOTE_POOL].filter(q => { const s = same(q.task); if (OUT.test(q.id) || ids.has(q.id) || sig.has(s) || (q.task.mode as string) === 'codebreak' || (q.task.practice && q.task.mode !== 'hilo')) return false; ids.add(q.id); sig.add(s); return true; });
}
