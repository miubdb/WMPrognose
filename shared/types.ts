// Gemeinsame Typen für Server, Inhalte und Client.

/** 'codebreak' ist ein Altmodus: wird nicht mehr angeboten, bestehende Inhalte/Pakete bleiben aber les- und spielbar. */
export type Mode = 'geo' | 'rank' | 'estimate' | 'glitch' | 'codebreak' | 'unique' | 'match' | 'link' | 'vote' | 'bluff' | 'corridor' | 'twist' | 'pixel' | 'duel' | 'arena' | 'sound' | 'timeline' | 'panic' | 'impostor' | 'hilo' | 'lineup';
export type MapKind = 'world' | 'europe' | 'germany';

// ---------- Avatar ----------
export interface Avatar {
  face: number; // Gesichtsausdruck
  skin: number;
  hair: number; // Frisur
  hairColor: number;
  hat: number; // Kopfbedeckung
  shirt: number; // Trikot-Stil
  shirtColor: number;
  acc: number; // Accessoire
  bg: number; // Akzentfarbe (je Raum einmalig)
  /** eigenes Bild: Adresse auf dem Spielserver (setzt nur der Server) */
  photo?: string;
}
export const AVATAR_LIMITS: Record<Exclude<keyof Avatar, 'photo'>, number> = {
  face: 8, skin: 6, hair: 9, hairColor: 8, hat: 6, shirt: 5, shirtColor: 10, acc: 7, bg: 8,
};

// ---------- Inhalte ----------
export interface GeoTask {
  mode: 'geo';
  prompt: string;
  map: MapKind;
  answer: { lat: number; lon: number; label: string };
  seconds: number;
  points: number;
  explain: string;
}
export interface RankTask {
  mode: 'rank';
  prompt: string; // Kategorie / Kriterium
  topLabel: string; // z. B. "höchster Wert"
  bottomLabel: string;
  /** Begriffe in KORREKTER Reihenfolge (Platz 1 zuerst). Genau 5. */
  items: { text: string; value?: string }[];
  /** Reihenfolge, in der die Begriffe gezeigt werden (Indizes in items). */
  order: number[];
  secondsPerItem: number;
  /** Bedienvariante: 'sequence' (Standard, nacheinander) oder 'sort' (alle fünf sichtbar, sortieren). Paketregel rankVariant kann überschreiben. */
  variant?: 'sequence' | 'sort';
  points: number;
  explain: string;
}
export interface EstimateTask {
  mode: 'estimate';
  prompt: string;
  unit: string;
  answer: number;
  seconds: number;
  betSeconds: number;
  /** Maximale Punkte für die beste Schätzung. */
  points: number;
  /** Mögliche Einsätze. */
  bets: number[];
  explain: string;
}
/** Trefferzone in Szenenkoordinaten (1000×600). hw/hh = halbe Breite/Höhe der engen Box um das veränderte Objekt; r nur noch für alte Zonen ohne Box. */
export interface GlitchZone { x: number; y: number; r: number; hw?: number; hh?: number }
export interface GlitchTask {
  mode: 'glitch';
  prompt: string; // Suchauftrag (nach der Betrachtungsphase)
  viewPrompt: string; // Anweisung während der Betrachtungsphase
  scene: string; // Szenen-ID
  viewSeconds: number;
  seconds: number;
  points: number;
  explain: string;
  /** Optionale feste Zonen (sonst aus dem Unterschied der Szenen berechnet). */
  zones?: GlitchZone[];
}
export interface CodeTask {
  mode: 'codebreak';
  prompt: string;
  /** Optionale monospaced Darstellung (Raster, Folgen). */
  display?: string;
  input: 'text' | 'number';
  /** Akzeptierte Antworten (normalisiert verglichen). */
  answers: string[];
  hints: string[];
  seconds: number;
  points: number;
  explain: string;
}
export interface UniqueTask {
  mode: 'unique';
  prompt: string;
  /** Antwortliste ist vollständig: Unbekanntes wird automatisch als ungültig gewertet (z. B. Farben der Flagge) */
  closed?: boolean;
  placeholder: string;
  valid: { name: string; variants: string[] }[];
  seconds: number;
  /** Punkte für eine einmalige, gültige Antwort. */
  pointsUnique: number;
  /** Punkte für eine mehrfach genannte, gültige Antwort. */
  pointsShared: number;
  explain: string;
}
/** MATCHMAKER: sechs Paare verbinden. pairs[i].right gehört zu pairs[i].left; order = Anzeigereihenfolge der rechten Spalte (Permutation). */
export interface MatchTask {
  mode: 'match';
  prompt: string;
  pairs: { left: string; right: string; leftImg?: string; rightImg?: string }[];
  order: number[];
  seconds: number;
  /** abgeleitet: 6 × 50 */
  points: number;
  explain: string;
}
/** DIE VERBINDUNG: vier nacheinander erscheinende Hinweise, eine gemeinsame Lösung. */
export interface LinkTask {
  mode: 'link';
  prompt: string;
  clues: string[];
  answer: string;
  accept: string[];
  clueSeconds: number;
  /** optionales Lösungsbild (data:-URI), erscheint erst bei der Auflösung am Fernseher */
  image?: string;
  /** abgeleitet: maximal erreichbare Punkte (Hinweis 1) */
  points: number;
  explain: string;
}
/** LÜGEN HABEN KURZE BEINE: Alle erfinden eine glaubwürdige falsche Antwort, dann wird die echte unter allen gesucht. */
export interface BluffTask { mode: 'bluff'; prompt: string; answer: string; accept: string[]; seconds: number; pickSeconds: number; points: number; bluffPoints: number; explain: string }
/** SCHÄTZKORRIDOR: Einen Zahlenbereich angeben, der die Lösung enthält – je enger, desto mehr Punkte. */
export interface CorridorTask { mode: 'corridor'; prompt: string; unit: string; answer: number; seconds: number; points: number; explain: string }
/** VERDREHTE WELT: Ein bekannter Titel/Begriff wurde ins Gegenteil verdreht – wie lautet das Original? */
export interface TwistTask { mode: 'twist'; prompt: string; twisted: string; answer: string; accept: string[]; seconds: number; points: number; explain: string }
/** PIXELPANIK: Ein Bild wird stufenweise schärfer (Stufen vorab erzeugt, Originalstufe nur auf dem TV). */
export interface PixelTask { mode: 'pixel'; prompt: string; answer: string; accept: string[]; levels: string[]; /** Stärke der Verpixelung, mit der die Stufen erzeugt wurden (fehlt = frühere Stufen) */ strength?: 1 | 2 | 3; levelSeconds: number; points: number; explain: string }
export interface McQuestion { q: string; options: string[]; correct: number }
/** DUELL DER DEPPEN: Zwei Spieler duellieren sich in drei Multiple-Choice-Fragen, die anderen tippen auf den Sieger. */
export interface DuelTask { mode: 'duel'; prompt: string; questions: McQuestion[]; seconds: number; points: number; explain: string }
/** DIE ARENA: Alle beantworten dieselben (steigend schweren) Fragen, wer falsch liegt, scheidet aus. */
export interface ArenaTask { mode: 'arena'; prompt: string; questions: McQuestion[]; seconds: number; points: number; explain: string }
/** TONSPUR: Ein Geräusch erkennen (erstes Abspielen, zweites Abspielen, Hinweis). */
export interface SoundTask { mode: 'sound'; prompt: string; answer: string; accept: string[]; audio: string; audio2?: string; hint: string; playSeconds: number; points: number; explain: string }
/** ZEITSPRUNG: Ein Ereignis zwischen vier feste Ankerereignisse einordnen. */
export interface TimelineTask { mode: 'timeline'; prompt: string; anchors: { year: number; label: string }[]; answerYear: number; answerLabel: string; seconds: number; points: number; explain: string }
/** HIGHER OR LOWER: Karten mit Zahlenwert; 'compare' = höher oder niedriger, 'place' = in die Reihe einordnen. items[0] liegt zu Beginn offen. */
export interface HiloTask { mode: 'hilo'; prompt: string; variant: 'compare' | 'place'; unit: string; /** Datenstand, z. B. „Stand 2025“ */ asof?: string; lowLabel?: string; highLabel?: string; items: { name: string; value: number; image?: string }[]; seconds: number; /** Punkte je richtiger Karte */ points: number; explain: string }
/** AUS DER REIHE: Reihum sucht sich jeder eine Karte aus und ordnet sie ein. 'line' = wachsende Reihe, 'rank' = feste Rangplätze (value = Rang). */
export interface LineupItem { name: string; value: number; image?: string; /** Zusatz zum Wert, z. B. „71 Tore“ – erscheint erst, wenn die Karte liegt */ note?: string }
export interface LineupTask { mode: 'lineup'; prompt: string; variant: 'line' | 'rank'; /** nur Rangliste: genau den Rang treffen oder zwischen bekannte Karten legen */ place: 'exact' | 'between'; unit: string; asof?: string; lowLabel?: string; highLabel?: string; items: LineupItem[]; /** Index der Startkarte */ start: number; lives: number; seconds: number; /** Punkte je richtiger Karte */ points: number; /** Zusatzpunkte für alle, die am Ende noch Leben haben */ bonus: number; explain: string }
/** Buzzer-Regeln einer Spielrunde. wrong: was nach einer falschen Antwort passiert. */
export interface BuzzerOpts { on: boolean; wrong: 'open' | 'next' | 'end'; minus: number; answerSeconds: number }
export interface BuzzerView {
  on: boolean; opts?: BuzzerOpts; gen: number; open: boolean; active: string | null; worth: number; tried: string[]; answerUntil: number | null;
  /** knappe Entscheidung: Abstand in ms bzw. Los, wenn nicht messbar */
  close: { order: { pid: string; d: number }[]; lot: boolean } | null;
  state: 'locked' | 'ready' | 'pressed' | 'me' | 'other' | 'out';
}
/** PANIK / HOT WIRE: Kooperativ einen Code entschärfen – jeder Spieler kennt nur einen Teil der Hinweise. */
export interface PanicTask { mode: 'panic'; prompt: string; code: string; clues: string[]; seconds: number; points: number; explain: string }
/** HOCHSTAPLER: Alle kennen ein geheimes Wort – bis auf einen. Hinweise geben, den Hochstapler enttarnen. */
export interface ImpostorTask { mode: 'impostor'; prompt: string; word: string; accept: string[]; seconds: number; voteSeconds: number; points: number; explain: string }
/** Proberunde: interaktive Beispielaufgabe ohne Wertung (Punkte werden nie vergeben). */
export interface TaskBase { practice?: boolean; /** Antwortart nur für diese Frage (fehlt = wie die Runde) */ answerBy?: 'buzzer' | 'input'; /** Bild zur Auflösung (data:-URI), erscheint erst mit der Lösung am Fernseher */ image?: string; /** Redaktionshinweis: offene Prüfpflicht / Vorbehalt – erscheint als Warnung bei der Paketprüfung */ review?: string }
/** KICKBASE-KONSENS (nur Finale): alle beantworten dieselbe Gruppenfrage, indem sie geheim einen Mitspieler wählen; Punkte für die Wahl(en) mit den meisten Stimmen. */
export interface VoteTask { mode: 'vote'; prompt: string; seconds: number; points: number; explain: string; /** zusätzlicher wählbarer Kandidat ohne Spielerkonto (z. B. „Michael (Showmaster)“) */ candidate?: string }
export type TaskDef = (GeoTask | RankTask | EstimateTask | GlitchTask | CodeTask | UniqueTask | MatchTask | LinkTask | VoteTask | BluffTask | CorridorTask | TwistTask | PixelTask | DuelTask | ArenaTask | SoundTask | TimelineTask | PanicTask | ImpostorTask | HiloTask | LineupTask) & TaskBase;

/** Regeln eines Spielepakets (fairere Verteilung bei freier Kategorienwahl, Startguthaben). */
export interface PackRules {
  startCredit?: number; maxFootball?: number; maxPerMode?: number;
  /** BLIND RANK: 'task' = je Frage festgelegt (Standard), 'sequence' = Begriffe nacheinander, 'sort' = alle fünf sichtbar und sortieren */
  rankVariant?: 'task' | 'sequence' | 'sort';
  /** Branding: Titel der Show (TV-Eröffnung) und Gewinnerbezeichnung der Siegerehrung */
  showTitle?: string; winnerTitle?: string;
  /** Gewertete Aufgaben je regulärem Spielmodus im festen Showablauf: 4 = kompakte, 5 = längere Show (Proberunden zählen nicht). */
  tasksPerMode?: number;
  /** SETZ AUF MICH: eigene Einsatzstufen (leer = je Frage) und Bonus für die beste Schätzung (0 = kein Bonus) */
  estimateBets?: number[]; estimateBonus?: number;
  /** persönliche Note: Zeile unter dem Showtitel, Zeile unter dem Sieger, Titel der Zwischenstände (z. B. „Marktwert-Update“) */
  tagline?: string; winnerLine?: string; boardTitle?: string;
  /** EINZIGARTIG: Punkte für eine einmalige gültige Antwort (0 = je Frage) */
  uniquePoints?: number;
  /** WO ZUR HÖLLE: die Zeit der Frage gilt auch unter 60 Sekunden */
  geoOwnTime?: boolean;
  /** MATCHMAKER: Punkte für alle Paare (anteilig je Paar) und fester Tempo-Bonus nach Platz, nur für vollständig richtige Lösungen */
  matchPoints?: number; matchBonus?: number[];
  /** PIXELPANIK: Punkte je Bildstufe (fünf Werte) */
  pixelPoints?: number[];
  /** KONSENS: Punkte nur bei einer eindeutig meistgewählten Person, Gleichstand an der Spitze bringt nichts */
  voteClear?: boolean;
  /** SETZ AUF MICH: nur die festen Einsatzstufen, dafür unabhängig vom Punktestand (auch ins Minus) */
  betsFixed?: boolean;
  /** SETZ AUF MICH: nur die beste Schätzung zählt (absolute Abweichung), Einsatz frei von 0 bis zum eigenen Punktestand */
  allIn?: boolean;
  /** SETZ AUF MICH: höchster Einsatz in Prozent des Punktestands (fehlt = alles) */
  betCap?: number;
  /** SETZ AUF MICH: Sekunden zum Schätzen und zum Wetten (fehlt = 40 und 35) */
  estimateSecs?: [number, number];
  /** Eigener Bildschirm „Das Finale“ vor der Spielerklärung der Finalrunde */
  finalCard?: boolean;
  /** Bild des Showmasters für die Abstimmung (data-URI) */
  hostPhoto?: string;
  /** Fester Ablauf: nach jeder Runde automatisch ein Zwischenstand („Marktwert-Update“) */
  boardEveryRound?: boolean;
  /** KONSENS: Name des Showmasters, wenn er zur Wahl stehen soll (spielt nicht mit, bekommt keine Punkte) */
  hostName?: string;
  /** Vorauswahl beim Öffnen des Raums: Showformat und Zahl der Teams (fehlt = klassisch, Einzelwertung) */
  format?: 'fixed' | 'wall' | 'random'; teams?: number;
}
/** Ablaufmodell eines Raums: fester Showablauf (Standard) oder klassische Kategorienwand. */
export type Flow = 'show' | 'classic';
/** Showformat eines Raums mit festem Paketablauf: Reihenfolge wie geplant, Spielwand (Spieler wählen) oder Überraschungsshow (zufällig). */
export type ShowFormat = 'fixed' | 'wall' | 'random';
export type PickRule = 'turns' | 'last' | 'winner';
export interface TeamView { id: string; name: string; color: number; score: number | null; rank: number | null; size: number }
/** Schritt der festen Show: eine Runde (Kategorie/Kachel), die Überraschungsrunde, das Finale oder ein Zwischenstand. */
export type ShowStep = { k: 'round' | 'surprise' | 'final'; cat: string } | { k: 'board' };
/** Fester Inhaltsstand, mit dem ein Raum läuft (unveränderlich nach Veröffentlichung). */
export interface Book {
  tiles: TileDef[];
  /** fester Showablauf (cat = Kachel-ID in tiles); fehlt bei rein klassischen Paketen */
  show?: ShowStep[];
  /** true, wenn das Paket zusätzlich den klassischen Wand-Modus unterstützt (bei Paketen mit festem Showablauf optional) */
  classic?: boolean;
  scenes?: Record<string, import('./scenes').Scene>;
  rules?: PackRules;
  /** Paket-ID@Version, nur Information */
  ref?: string;
}

export interface TileDef {
  id: string;
  title: string;
  topic: string;
  icon: string;
  color: string; // Akzentfarbe
  mode: Mode;
  kind: 'tile' | 'surprise' | 'final';
  football: boolean;
  blurb: string; // Regelkarte (Kurz)
  /** Buzzer statt Texteingabe (nur Verbindung, Pixelpanik, Tonspur, Verdrehte Welt) */
  buzzer?: BuzzerOpts;
  tasks: TaskDef[];
}

// ---------- Zustand ----------
export type Phase = 'lobby' | 'intro' | 'wall' | 'round' | 'scoreboard' | 'ceremony' | 'ended';
/** look = Schätzungen ansehen, bevor gewettet wird (Setz auf mich) */
export type Stage = 'intro' | 'view' | 'open' | 'look' | 'bet' | 'locked' | 'review' | 'reveal';

export interface PlayerPublic {
  id: string;
  name: string;
  avatar: Avatar;
  score: number | null; // null = verborgen
  rank: number | null;
  connected: boolean;
  answered: boolean;
  seatReleased: boolean;
  /** virtueller Mitspieler im Testmodus */
  bot?: boolean;
  joinedOrder: number;
  teamId?: string;
}

export interface TileView {
  id: string;
  title: string;
  topic: string;
  icon: string;
  color: string;
  status: 'open' | 'selected' | 'played';
  /** Wegen Verteilungsregeln (Fußball-/Modus-Limit) aktuell nicht wählbar */
  blocked?: boolean;
  kind: 'tile' | 'surprise' | 'final';
  mode?: Mode; // erst nach dem Öffnen sichtbar
  /** Sieger der gespielten Runde */
  winner?: string;
}

export interface RoundView {
  /** Regeln waren schon zu sehen; goAt = startet dann von selbst; rules = Regelkarte ist gerade eingeblendet */
  quick?: boolean; goAt?: number; rules?: boolean;
  /** Finalbildschirm steht noch, die Spielerklärung kommt erst danach */
  card?: boolean;
  /** Auflösung in Schritten: n von of sind schon zu sehen */
  show?: { n: number; of: number };
  /** Zahlen für die Spielerklärung */
  facts?: Record<string, any>;
  rid: string;
  tileId: string;
  title: string;
  topic: string;
  icon: string;
  color: string;
  mode: Mode;
  kind: 'tile' | 'surprise' | 'final';
  blurb: string;
  taskIndex: number;
  taskCount: number;
  /** Proberunde (ungewertet) */
  practice: boolean;
  /** Zähler nur über gewertete Aufgaben: Nr. der aktuellen gewerteten Aufgabe (0 bei Probe) und Anzahl gewerteter Aufgaben der Runde */
  scoredIndex: number;
  scoredCount: number;
  stage: Stage;
  deadline: number | null;
  pausedLeft: number | null;
  stageSeconds: number | null;
  points: number; // Budget dieser Aufgabe
  /** modusspezifische Daten (rollenabhängig gefiltert) */
  data: any;
  /** nur Showmaster, nur vor dem Start: Vorschlag für Sonderrollen (Duellanten, Entschärfer, Hochstapler) */
  assign?: { kind: string; need: number; pids: string[] };
  /** Auflösung (nur im Stage 'reveal') */
  reveal: any | null;
  buzzer?: BuzzerView;
  /** gebuchte Punkte dieser Aufgabe je Spieler (nur Auflösung; Proberunde: so wäre es gewesen) */
  results?: Record<string, number>;
}

export interface ScoreboardView {
  title: string;
  reason: string;
  /** was/place: Platz beim vorigen und beim jetzigen Zwischenstand (fehlt beim ersten) */
  standings: { id: string; score: number; prev: number; was?: number; place?: number }[];
  teams?: { id: string; score: number; prev: number }[];
}

export interface View {
  v: 1;
  seq: number;
  now: number;
  room: {
    code: string;
    phase: Phase;
    joinOpen: boolean;
    showPaused: boolean;
    sound: boolean;
    reduced: boolean;
    hideScores: boolean;
    act: string; // Anzeige: "Akt 1 – Kategorienwand" bzw. "Runde 2 von 6"
    flow: Flow;
    /** Programmübersicht der festen Show (nur Flow 'show') */
    /** Branding aus den Paketregeln */
    /** Bezeichnung der Zwischenstände (z. B. „Marktwert-Update“) */
    boardName?: string;
    brand?: { title: string; winner: string; tagline?: string; winnerLine?: string };
    /** kleines Live-Ranking am TV-Rand (Showmaster schaltet) */
    liveRank?: boolean;
    /** Hintergrundmusik (Showmaster): an/aus und Lautstärke 0–100 */
    music?: { on: boolean; vol: number };
    /** Zähler: der TV spielt bei jeder Änderung kurz einen Testton (Showmaster: „Ton testen“) */
    soundTest?: number;
    agenda?: { k: 'round' | 'surprise' | 'final' | 'board'; title: string; icon?: string; mode?: Mode; tasks?: number; state: 'done' | 'now' | 'todo' }[];
    progress: { tilesPlayed: number; tilesTotal: number };
    format?: ShowFormat;
    /** Automatik: nächster Schritt von selbst (at = Serverzeit, null = wartet auf den Showmaster) */
    auto?: { on: boolean; at: number | null };
    teams?: TeamView[];
    /** Testshow: zählt nicht zur Fragenhistorie */
    test?: boolean;
  };
  players: PlayerPublic[];
  wall: null | { tiles: TileView[]; pickerId: string | null; pickNo: number; pickerMayPick: boolean };
  round: RoundView | null;
  scoreboard: ScoreboardView | null;
  ceremony: null | { step: number; steps: number; stepTitle: string; standings: { id: string; score: number; delta: number; place: number }[]; teams?: { id: string; score: number; place: number }[] };
  me?: { id: string; recovery: string; score: number | null; rank: number | null };
  /** kleine Verwaltungsansicht (Laptop, nachdem das Handy übernommen hat) */
  desk?: { tvs: number; hosts: number };
  host?: { pin: string; recoveries: Record<string, string>; log: LogLine[]; scoreLog: ScoreEntry[]; tilesLeft: string[]; planNext: string; undo: string | null; /** „Zurück“ führt in eine andere Frage */ undoFar?: boolean; /** Laptop mit Verwaltungsansicht */ desks?: number; pickRule?: PickRule; /** verbundene Fernseher */ tvs: number; group?: string };
  isPicker?: boolean;
}

export interface LogLine { at: number; text: string }
export interface ScoreEntry { id: number; key: string; pid: string; requested: number; applied: number; label: string; at: number; manual?: boolean }

// ---------- Netzwerk ----------
export type ClientMsg =
  | { t: 'hello'; role: 'tv' | 'host' | 'player'; room: string; key?: string }
  | { t: 'act'; reqId: string; a: Action }
  | { t: 'pong' }
  | { t: 'sync'; c: number };

export type ServerMsg =
  | { t: 'state'; view: View }
  | { t: 'hello_ok'; role: string; now: number }
  | { t: 'ack'; reqId: string; ok: boolean; err?: string; dup?: boolean; info?: any }
  | { t: 'ping' }
  | { t: 'sync'; c: number; s: number }
  | { t: 'kicked'; reason: string }
  | { t: 'error'; err: string };

export type Action =
  // Spieler
  /** rid/st binden die Eingabe an genau die Frage und Phase, die auf dem Handy zu sehen war */
  | { k: 'submit'; payload: any; rid?: string; st?: string }
  | { k: 'pick'; tileId: string }
  | { k: 'hint'; rid?: string; st?: string }
  /** Karte ist geladen (Geo-Fragen starten erst, wenn alle spielbereit sind) */
  | { k: 'ready'; rid: string }
  | { k: 'h.rules'; show: boolean }
  | { k: 'setAvatar'; name?: string; avatar?: Avatar }
  // Host
  | { k: 'h.joinOpen'; open: boolean }
  | { k: 'h.startShow' }
  | { k: 'h.introDone' }
  | { k: 'h.pick'; tileId: string }
  | { k: 'h.liveRank'; on: boolean }
  | { k: 'h.music'; on?: boolean; vol?: number }
  | { k: 'h.setPicker'; pid: string }
  | { k: 'h.begin'; card?: boolean }            // Aufgabe starten (intro -> view/open)
  | { k: 'h.lock' }
  | { k: 'h.reveal' }
  | { k: 'h.more'; n: number; all?: boolean }   // Auflösung: nächsten Schritt (Hinweis, Bildstufe, Tipp) oder alles zeigen; n = zuletzt gesehener Stand
  | { k: 'h.next' }             // weiter nach Auflösung
  | { k: 'h.pause'; paused: boolean }
  | { k: 'h.addTime'; seconds: number }
  | { k: 'h.restartTask' }
  | { k: 'h.skipTask' }
  | { k: 'h.skipTile' }
  | { k: 'h.assign'; pids: string[] }
  | { k: 'h.soundTest' }
  | { k: 'h.review'; groupKey: string; decision: 'valid' | 'invalid' | 'auto' | 'split' | { mapTo: string } | { sameAs: string } }
  | { k: 'h.adjust'; pid: string; delta: number; note: string }
  | { k: 'h.release'; pid: string }
  | { k: 'h.remove'; pid: string }
  | { k: 'h.scoreboard'; show: boolean }
  | { k: 'h.continue' }         // Zwischenstand/Wand weiter
  | { k: 'h.startFinal' }
  | { k: 'h.ceremonyNext' }
  | { k: 'h.end' }
  | { k: 'h.sound'; on: boolean }
  | { k: 'h.reduced'; on: boolean }
  | { k: 'h.showPause'; paused: boolean }
  | { k: 'h.backToWall' }
  | { k: 'h.undo' }                                   // letzten Schritt des Showmasters zurücknehmen
  | { k: 'h.auto'; on: boolean }
  | { k: 'h.hold' }                                   // nächsten automatischen Schritt einmal anhalten
  | { k: 'h.judge'; ok: boolean }                     // Buzzer: mündliche Antwort werten
  | { k: 'h.buzz'; op: 'open' | 'lock' | 'give'; pid?: string }
  | { k: 'h.buzzer'; opts: BuzzerOpts }               // Buzzer für die laufende Runde ein-/ausschalten (vor dem Start)
  | { k: 'h.mark'; pid: string; points: number }      // Bewertung dieser Aufgabe korrigieren
  | { k: 'h.turn'; op: 'skip' | 'ok' | 'no' }         // AUS DER REIHE: Zug überspringen bzw. letzte Entscheidung korrigieren
  | { k: 'h.teams'; n: number }                       // 0 = Einzelwertung, sonst 2–4 Teams (automatisch verteilt)
  | { k: 'h.setTeam'; pid: string; teamId: string }
  | { k: 'h.teamName'; teamId: string; name: string }
  | { k: 'h.pickRule'; rule: PickRule }
  | { k: 'h.skipPractice' };
