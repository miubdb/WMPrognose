// Interner (persistenter) Zustand eines Raums.
import type { Avatar, Phase, Stage, ScoreEntry, LogLine, Flow, ShowFormat, PickRule } from '../shared/types';

export interface PlayerRec {
  id: string;
  name: string;
  avatar: Avatar;
  tokenHash: string;
  recovery: string;
  score: number;
  joinedOrder: number;
  released: boolean;
  lastSeen: number;
  removed?: boolean;
  teamId?: string;
  /** eigenes Bild (kleine Data-URL); in Ansichten steht nur die Adresse */
  photo?: string;
  photoV?: number;
  /** virtueller Mitspieler (Testmodus) */
  bot?: boolean;
}

/** 'tile:<id>' = feste Show: diese Kachel direkt starten. */
export type PlanStep = 'wall' | 'surprise' | 'board' | 'final' | `tile:${string}`;

export interface RoundState {
  tileId: string;
  taskIndex: number;
  stage: Stage;
  stageStartedAt: number;
  deadline: number | null;
  pausedLeft: number | null;
  stageSeconds: number | null;
  /** modusweiter Zustand */
  m: any;
  /** je Spieler: Antworten/Zustand */
  pm: Record<string, any>;
  /** Ergebnis (nach Auflösung) */
  result: { entries: { pid: string; delta: number; label: string }[]; reveal: any; /** Proberunde: Punkte, die es gegeben hätte */ shown?: { pid: string; delta: number; label: string }[] } | null;
  /** Anzahl Neustarts dieser Aufgabe (für Schlüssel/Audit) */
  attempt: number;
  /** Regeln dieses Spiels waren schon zu sehen: nur kurze Ankündigung statt Regelkarte */
  quick?: boolean;
  /** Finalbildschirm steht noch */
  card?: boolean;
  /** Zeitpunkt, zu dem die Frage von selbst startet (null = der Showmaster startet) */
  goAt?: number | null;
  /** Der Showmaster hat gestartet, es fehlen aber noch Karten auf Handys: spätestens dann geht es los */
  waitUntil?: number;
  ready?: Record<string, true>;
  /** Nach „Zurück“ nicht sofort wieder automatisch auflösen */
  hold?: boolean;
  frozenAt?: number;
}

export interface Room {
  code: string;
  /** Paketversion (Inhaltsstand) dieses Raums, z. B. "standard-1@1" */
  bookId?: string;
  /** Ablaufmodell; fehlt bei älteren Räumen → klassisch (Kategorienwand) */
  flow?: Flow;
  /** Live-Ranking am TV-Rand (Standard an) und Hintergrundmusik (Standard aus) */
  liveRank?: boolean;
  music?: { on: boolean; vol: number };
  createdAt: number;
  hostKeyHash: string;
  hostPin: string;
  hostPinHash: string;
  /** frühere Showmaster-Geräte: sehen nur noch die kleine Verwaltungsansicht */
  deskKeys?: string[];
  /** Regelkarte vom Showmaster noch einmal eingeblendet */
  rulesOpen?: boolean;
  /** letzte Mischungen (gegen wiederkehrende Muster) */
  boards?: number;
  mix?: Record<string, string>;
  tileStartedAt?: number;
  phase: Phase;
  joinOpen: boolean;
  showPaused: boolean;
  frozen: boolean;
  sound: boolean;
  reduced: boolean;
  hideScores: boolean;
  players: PlayerRec[];
  nextPlayerNo: number;
  seq: number;
  plan: PlanStep[];
  planIdx: number;
  tileStatus: Record<string, 'open' | 'selected' | 'played'>;
  pickOrder: string[];
  pickNo: number;
  pickerId: string | null;
  round: RoundState | null;
  scoreLog: ScoreEntry[];
  scoreSeq: number;
  scoreboard: { title: string; reason: string; prev: Record<string, number>; first?: boolean; manual?: boolean } | null;
  lastBoard: Record<string, number>;
  ceremonyStep: number;
  tilesPlayed: number;
  log: LogLine[];
  /** Idempotenz: reqId -> Antwort */
  processed: Record<string, any>;
  processedOrder: string[];
  seed: number;
  /** Rotation für Sonderrollen je Spiel (Duellanten, Entschärfer, Hochstapler) */
  rot?: Record<string, Record<string, number>>;
  /** Zähler für den Ton-Test des Showmasters */
  soundTest?: number;
  format?: ShowFormat;
  pickRule?: PickRule;
  /** Sieger je gespielter Runde (Spielwand) */
  tileWinner?: Record<string, string>;
  teams?: { id: string; name: string; color: number }[];
  /** Automatik: key = Situation, für die at berechnet wurde */
  auto?: { on: boolean; key?: string; at?: number | null };
  /** übersprungene Proberunden dieses Abends */
  noPractice?: boolean;
  /** Punktestände dürfen unter 0 fallen (fehlt bei Räumen früherer Versionen: dort endet der Stand bei 0) */
  neg?: boolean;
  /** Testshow mit virtuellen Mitspielern: kommt nie in die Fragenhistorie */
  test?: boolean;
  /** Spielgruppe dieses Abends */
  group?: { id: string; name: string };
}
