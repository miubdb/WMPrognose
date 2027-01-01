// Vorschau: spielt eine einzelne Aufgabe mit der ECHTEN Engine in einem flüchtigen Raum (nie gespeichert, nie mit echten Räumen verbunden).
import { rankPlaces } from './lineup';
import { validSlots } from './hilo';
import type { Avatar, BuzzerOpts, TaskDef, TileDef, View } from '../shared/types';
import { clueSecs } from '../shared/scoring';
import { timelineSlot } from '../shared/scoring';
import { BUZZER_MODES, normalizeBuzzer, normalizeTask, validateTask } from '../shared/validate';
import type { Scene } from '../shared/scenes';
import { Engine } from './engine';
import { glitchZones } from './modes';

const av = (i: number): Avatar => ({ face: i % 8, skin: (i * 2) % 6, hair: (i * 3) % 9, hairColor: (i * 5) % 8, hat: i === 1 ? 4 : 0, shirt: i % 5, shirtColor: (i * 3) % 10, acc: i === 2 ? 2 : 0, bg: (i * 2) % 8 });
export const SAMPLE_NAMES = ['Anna', 'Ben', 'Cem', 'Dana'];

export const FORMULAS: Record<string, string> = {
  geo: 'Punkte nach tatsächlicher Entfernung (Großkreis, km): Maximalpunkte × e^(−(km − Treffertoleranz)/Skala); Skala Deutschland 50 km, Europa 180 km, Welt 600 km (z. B. Europa 250 Punkte: 9 km ≈ 245, 113 km ≈ 137). Gleiche Entfernung = gleiche Punkte, unabhängig von den Mitspielern. Keine Abgabe = 0.',
  rank: 'Nacheinander-Variante: Budget × richtig angeordnete Paare ÷ 10 (10 Paarvergleiche bei 5 Begriffen). Sortier-Variante (alle fünf sichtbar): Budget ÷ 5 für jeden Begriff auf der exakt richtigen Position (bei 250 Punkten: 50 je Begriff).',
  estimate: 'Beste Schätzung = volles Budget, danach nach Platz abgestuft (100/75/55/40/28/18/10 %); Rangfolge nach |ln(Tipp/Lösung)|. Einsatz: +Einsatz bei Treffer auf den besten Tipp, sonst −Einsatz (höchstens so viel, wie man besitzt).',
  glitch: 'Nur zwei Ergebnisse: Treffer (innerhalb der Objektbox plus Fingertoleranz) = volle Punkte, sonst oder keine Abgabe = 0. Keine Trostpunkte.',
  codebreak: 'Ohne Hinweis 100 %, mit 1/2/3 Hinweisen 75/50/25 %. Falsch = 0. Geschwindigkeit zählt nicht.',
  match: '50 Punkte je richtig verbundenem Paar, höchstens 300. Keine Minuspunkte, kein Zeitbonus – nur die Richtigkeit zählt. Die Zuordnung zählt, wie sie bei Ablauf der Zeit (oder bei der endgültigen Abgabe) steht.',
  link: 'Eine endgültige Antwort. Richtig nach Hinweis 1/2/3/4 = 300/225/150/75 Punkte, falsch oder keine Antwort = 0. Die Hinweisstufe bestimmt der Server beim Eingang der Antwort.',
  vote: 'KONSENS: Jeder wählt geheim einen Mitspieler. Die Wahl(en) mit den meisten Stimmen erhalten Punkte – bei Gleichstand alle häufigsten Wahlen. Man darf auch sich selbst wählen.',
  pixel: 'Erkannt auf Stufe 1/2/3/4/5 = 300/240/180/120/60 Punkte, falsch = 0. Ein Versuch; die Stufe bestimmt der Server beim Eingang der Antwort.',
  duel: 'Duellsieger 250, Verlierer 0, Unentschieden je 75. Richtige Siegerprognose der Zuschauer 100 (bei Unentschieden kein Verlust). Nur das Wissen zählt, nicht die Schnelligkeit.',
  arena: 'Je überlebter Frage 50 Punkte, alle drei überlebt: zusätzlich 150 (max. 300). Wer falsch oder gar nicht antwortet, scheidet aus. Keine Minuspunkte.',
  sound: 'Richtig nach erstem Hören 300, nach zweitem Hören 200, mit Hinweis 100, falsch 0. Ein Versuch.',
  timeline: 'Richtiges Zeitfeld 250 Punkte, direkt benachbartes Feld 100, sonst 0.',
  panic: 'Kooperativ: Gelöst = 200 Punkte für jeden Spieler, blitzschnell (mehr als die halbe Zeit übrig) zusätzlich 50. Drei Versuche für den Entschärfer, sonst 0.',
  impostor: 'Hochstapler nicht enttarnt 300; enttarnt, aber Wort erraten 150; jeder, der den Hochstapler richtig verdächtigt, 100.',
  bluff: 'Richtige Antwort erkannt = Punkte (z. B. 200); für jeden Mitspieler, der auf deine erfundene Antwort hereinfällt, gibt es Täuschungspunkte (z. B. 100). Gleiche Lügen werden zusammengefasst. Die eigene Lüge ist nicht wählbar. Keine Minuspunkte.',
  hilo: 'Je richtiger Karte die eingestellten Punkte (Standard 100). Vergleich: alle tippen gleichzeitig, bei gleichem Wert sind beide Tipps richtig. Einordnen: reihum, zwei Fehler und man ist raus; bei gleichem Wert gilt jede angrenzende Stelle.',
  lineup: 'Je richtig gelegter Karte die eingestellten Punkte (Standard 100). Falsch oder Zeit um kostet ein Leben, keine Punkte. Wer am Ende noch Leben und mindestens eine richtige Karte hat, bekommt den Bonus (Standard 100).',
  corridor: 'Nur Treffer zählen (Lösung liegt im Korridor): Punkte = Maximalpunkte × (1 − Breite ÷ (2 × |Lösung|)), mindestens 10 %. Schmal = viel, sehr breit = wenig, daneben = 0. Keine Minuspunkte.',
  twist: 'Richtiges Original = Punkte; Schnelligkeit zählt: sofort 100 %, kurz vor Ablauf 50 %. Falsch = 0, ein Versuch. Tippfehler werden bei längeren Begriffen toleriert.',
  unique: 'Nur eine gültige, einmalige Antwort bringt Punkte. Mehrfach genannte gültige Antworten und ungültige Antworten = 0. Bei „vollständiger Antwortliste“ wird Unbekanntes automatisch ungültig, sonst prüft der Showmaster.',
};

export interface PreviewMeta { title?: string; topic?: string; icon?: string; color?: string; blurb?: string; kind?: 'tile' | 'surprise' | 'final'; buzzer?: BuzzerOpts }
export interface PreviewFrame { label: string; tv: View; player: View; host: View }

export function buildPreview(rawTask: unknown, scenes: Record<string, Scene>, meta: PreviewMeta = {}, NAMES: string[] = SAMPLE_NAMES) {
  const task = normalizeTask(rawTask);
  const problems = validateTask(task, id => !!scenes[id]);
  if (problems.length) return { ok: false as const, problems, frames: [], scores: [], formula: FORMULAS[task.mode] ?? '' };
  const kind = meta.kind ?? 'tile';
  const bz = BUZZER_MODES.includes(task.mode) ? normalizeBuzzer(meta.buzzer) : undefined;
  const tile: TileDef = { ...(bz?.on ? { buzzer: bz } : {}), id: 'preview', title: meta.title || 'Vorschau-Kategorie', topic: meta.topic || 'Vorschau', icon: meta.icon || '👀', color: meta.color || '#8b5cf6', mode: task.mode, kind: 'tile', football: false,
    blurb: meta.blurb || 'Vorschau der Regelkarte', tasks: [task] };
  const eng = new Engine({ tiles: [tile], scenes, rules: { startCredit: 200, ...(task.mode === 'estimate' ? { allIn: true } : {}) } });
  let now = 1_900_000_000_000;
  const { room } = eng.newRoom('PREV', now);
  const ids: string[] = [];
  NAMES.forEach((n, i) => { const r = eng.join(room, n, av(i + 1), now); if (r.ok) ids.push(r.player.id); });
  const H = (a: any) => eng.act(room, { role: 'host' }, '', a, now);
  const P = (i: number, a: any) => { for (let j = i; j < ids.length; j += 4) eng.act(room, { role: 'player', pid: ids[j] }, '', a, now); };      // mehr als vier Mitspieler (Prüfungen) verhalten sich wie die ersten vier
  H({ k: 'h.startShow' }); H({ k: 'h.introDone' }); H({ k: 'h.pick', tileId: 'preview' });
  const frames: PreviewFrame[] = [];
  const snap = (label: string) => {
    const mk = (role: 'tv' | 'player' | 'host') => JSON.parse(JSON.stringify(eng.buildView(room, { role, pid: ids[0] }, now))) as View;
    const f = { label, tv: mk('tv'), player: mk('player'), host: mk('host') };
    for (const v of [f.tv, f.player, f.host]) { v.players.forEach(p => { p.connected = true; }); if (v.round) v.round.kind = kind; v.room.act = kind === 'final' ? 'Akt 4 – FINAL LOCK' : kind === 'surprise' ? 'Akt 2 – Überraschungsrunde' : 'Vorschau'; }
    frames.push(f);
  };
  snap('Regelkarte');
  H({ k: 'h.begin' });
  const t = task as TaskDef;
  if (bz?.on) {
    const press = (i: number) => { const v = eng.buildView(room, { role: 'player', pid: ids[i] }, now).round!.buzzer!; eng.act(room, { role: 'player', pid: ids[i] }, '', { k: 'submit', payload: { buzz: true, at: now, u: 2, gen: v.gen } }, now); now += 24; };
    const settle = () => { now += 300; eng.tick(room, now); };
    now += 4000; eng.tick(room, now); snap('Buzzer frei'); press(1); if (ids.length > 2) press(2); settle(); snap('Gebuzzert'); H({ k: 'h.judge', ok: false }); if (room.round!.stage === 'open') { snap('Falsch, wieder frei'); press(0); settle(); H({ k: 'h.judge', ok: true }); }
  } else switch (t.mode) {
    case 'geo': {
      snap('Aufgabe läuft');
      const a = t.answer; const off = [[0.4, -0.5], [6, 5], [-25, 30]];
      off.forEach(([dla, dlo], i) => P(i, { k: 'submit', payload: { lat: Math.max(-80, Math.min(80, a.lat + dla)), lon: Math.max(-175, Math.min(175, a.lon + dlo)) } }));
      snap('Antworten abgegeben'); H({ k: 'h.lock' }); snap('Alle Tipps auf der Karte'); break;
    }
    case 'rank': {
      snap('Erster Begriff');
      const step = (fn: (i: number, item: number, k: number) => number | null) => {
        for (let k = 0; k < 5; k++) {
          const item = t.order[k];
          for (let i = 0; i < 3; i++) { const slot = fn(i, item, k); if (slot !== null) { const pm: any = room.round!.pm[ids[i]]; const free = pm ? pm.slots.map((s: number, idx: number) => (s === -1 ? idx : -1)).filter((x: number) => x >= 0) : [0, 1, 2, 3, 4]; const use = free.includes(slot) ? slot : free[0]; P(i, { k: 'submit', payload: { step: k, slot: use } }); } }
          if (k === 2) snap('Dritter Begriff');
          H({ k: 'h.lock' });
        }
      };
      // Anna perfekt (Begriff n -> Platz n), Ben vertauscht die ersten beiden, Cem umgekehrt
      step((i, item) => (i === 0 ? item : i === 1 ? (item === 0 ? 1 : item === 1 ? 0 : item) : 4 - item));
      break;
    }
    case 'estimate': {
      snap('Schätzen');
      [1.02, 0.6, 3].forEach((f, i) => P(i, { k: 'submit', payload: { value: Math.max(1, Math.round(t.answer * f * 100) / 100) } }));
      H({ k: 'h.lock' }); snap('Schätzungen ansehen'); H({ k: 'h.lock' }); snap('Wetten');
      const bet = 100;
      P(0, { k: 'submit', payload: { amount: 0, target: null } }); P(1, { k: 'submit', payload: bet ? { amount: bet, target: ids[0] } : { amount: 0, target: null } }); P(2, { k: 'submit', payload: bet ? { amount: bet, target: ids[2] } : { amount: 0, target: null } });
      H({ k: 'h.lock' }); snap('Einsätze gesperrt'); break;
    }
    case 'glitch': {
      snap('Betrachtungsphase (TV zeigt Bild A)');
      H({ k: 'h.lock' }); snap('Suchphase (Bild B)');
      const z = glitchZones(t, scenes)[0];
      P(0, { k: 'submit', payload: { x: z.x, y: z.y } }); P(1, { k: 'submit', payload: { x: Math.min(990, z.x + Math.round(z.r * 1.5)), y: z.y } }); P(2, { k: 'submit', payload: { x: Math.max(10, 1000 - z.x), y: Math.max(10, 600 - z.y) } });
      H({ k: 'h.lock' }); snap('Markierungen auf dem TV'); break;
    }
    case 'codebreak': {
      snap('Aufgabe läuft');
      P(0, { k: 'submit', payload: { answer: t.answers[0] } });
      if (t.hints.length) { P(1, { k: 'hint' }); P(1, { k: 'submit', payload: { answer: t.answers[0] } }); }
      for (let i = 0; i < 3; i++) P(2, { k: 'submit', payload: { answer: 'x' + i } });
      H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'match': {
      room.round!.m = { L: [0, 1, 2, 3, 4, 5], R: t.order };        // Vorschau: feste Mischung, damit Bilder direkt aus der Frage kommen können
      snap('Aufgabe läuft');
      const posOf = (i: number) => t.order.indexOf(i);
      P(0, { k: 'submit', payload: { pairs: [0, 1, 2, 3, 4, 5].map(posOf), final: true } });
      P(1, { k: 'submit', payload: { pairs: [0, 1, 2, 3, 4, 5].map((i, k) => (k < 3 ? posOf(i) : posOf((i + 1) % 6))), final: true } });
      P(2, { k: 'submit', payload: { pairs: [posOf(1), posOf(0), -1, -1, -1, -1], final: false } });
      snap('Antworten abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'pixel': {
      snap('Stufe 1 (stark verpixelt)'); P(0, { k: 'submit', payload: { answer: t.answer } });
      now += (t.levelSeconds + 1) * 1000; eng.tick(room, now); now += (t.levelSeconds + 1) * 1000; eng.tick(room, now); snap('Stufe 3');
      P(1, { k: 'submit', payload: { answer: t.answer } }); P(2, { k: 'submit', payload: { answer: 'Irgendwas' } });
      H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'duel': {
      snap('Siegerprognose'); const d = (eng.buildView(room, { role: 'host' }, now).round?.data.duelists ?? []) as string[]; const spect = ids.filter(i => !d.includes(i));
      spect.forEach(i => P(ids.indexOf(i), { k: 'submit', payload: { winner: d[0] } })); H({ k: 'h.lock' }); snap('Duell: Frage 1');
      for (let q = 0; q < 3; q++) { P(ids.indexOf(d[0]), { k: 'submit', payload: { answer: t.questions[q].correct } }); P(ids.indexOf(d[1]), { k: 'submit', payload: { answer: (t.questions[q].correct + 1) % 4 } }); if (q === 0) snap('Frage 2'); }
      snap('Duell beendet'); break;
    }
    case 'arena': {
      snap('Herausforderung 1');
      for (let q = 0; q < 3; q++) { const alive = (eng.buildView(room, { role: 'host' }, now).round?.data.alive ?? []) as string[]; alive.forEach((id, k) => P(ids.indexOf(id), { k: 'submit', payload: { answer: k === 0 && q === 2 ? (t.questions[q].correct + 1) % 4 : t.questions[q].correct } })); if (q === 0) snap('Auswertung Frage 1'); if (room.round!.stage === 'bet') H({ k: 'h.lock' }); }
      break;
    }
    case 'sound': {
      snap('Erstes Hören'); P(0, { k: 'submit', payload: { answer: t.answer } });
      now += (t.playSeconds + 1) * 1000; eng.tick(room, now); snap('Zweites Hören'); P(1, { k: 'submit', payload: { answer: t.answer } });
      now += (t.playSeconds + 1) * 1000; eng.tick(room, now); snap('Mit Hinweis'); P(2, { k: 'submit', payload: { answer: 'Irgendwas' } }); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'timeline': {
      snap('Aufgabe läuft'); const c = timelineSlot(t.anchors.map(x => x.year), t.answerYear);
      P(0, { k: 'submit', payload: { slot: c } }); P(1, { k: 'submit', payload: { slot: Math.min(4, c + 1) } }); P(2, { k: 'submit', payload: { slot: c === 0 ? 3 : 0 } });
      snap('Positionen abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'panic': {
      snap('Hinweise verteilt (Entschärfer-Ansicht in „Handy“ je nach Spieler)'); const df = eng.buildView(room, { role: 'host' }, now).round?.data.defuser as string;
      P(ids.indexOf(df), { k: 'submit', payload: { code: t.code === '000' ? '111' : '000' } }); snap('Falscher Code'); P(ids.indexOf(df), { k: 'submit', payload: { code: t.code } }); snap('Entschärft'); break;
    }
    case 'impostor': {
      snap('Hinweise schreiben'); ids.forEach((id, i) => P(i, { k: 'submit', payload: { clue: 'Hinweis' + (i + 1) } })); snap('Abstimmung');
      const imp = eng.buildView(room, { role: 'host' }, now).round?.data.impostor as string; ids.forEach((id, i) => { if (id !== imp) P(i, { k: 'submit', payload: { vote: imp } }); });
      P(ids.indexOf(imp), { k: 'submit', payload: { vote: ids.find(x => x !== imp) } }); snap('Stimmen abgegeben'); H({ k: 'h.lock' }); break;
    }
    case 'bluff': {
      snap('Lügen schreiben');
      P(0, { k: 'submit', payload: { lie: 'Eine erfundene Antwort von Anna' } }); P(1, { k: 'submit', payload: { lie: 'Eine andere Erfindung von Ben' } }); P(2, { k: 'submit', payload: { lie: 'Cems Bluff' } }); P(3, { k: 'submit', payload: { lie: 'Danas Bluff' } });
      H({ k: 'h.lock' }); snap('Wahrheit suchen');
      const opts = (eng.buildView(room, { role: 'host' }, now).round?.data.options ?? []) as any[]; const truth = opts.find(o => o.truth), lie = opts.find(o => !o.truth);
      P(0, { k: 'submit', payload: { option: truth.id } }); P(1, { k: 'submit', payload: { option: lie.id } }); P(2, { k: 'submit', payload: { option: truth.id } });
      snap('Wahl abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'hilo': {
      snap('Erste Karte'); const last = t.items.length + 2;
      for (let i = 0; i < last && room.round!.stage === 'open'; i++) {
        const v = eng.buildView(room, { role: 'host' }, now).round!.data;
        if (t.variant === 'compare') { const up = t.items[v.k].value >= t.items[v.k - 1].value; P(0, { k: 'submit', payload: { guess: up ? 'hi' : 'lo' } }); P(1, { k: 'submit', payload: { guess: i % 2 ? 'hi' : 'lo' } }); P(2, { k: 'submit', payload: { guess: up ? 'lo' : 'hi' } }); H({ k: 'h.lock' }); }
        else { const w = ids.indexOf(v.turn), val = t.items[v.k].value; const good = v.line.findIndex((x: any) => x.value >= val); const s = good < 0 ? v.line.length : good; P(w, { k: 'submit', payload: { slot: w === 2 ? (s === 0 ? v.line.length : 0) : s } }); }
        if (i === 0) snap('Aufgedeckt'); if (i === 1) snap('Nächste Karte');
        H({ k: 'h.lock' });
      }
      break;
    }
    case 'lineup': {
      snap('Karte aussuchen');
      for (let i = 0; i < t.items.length * 2 && room.round!.stage === 'open'; i++) {
        const v = eng.buildView(room, { role: 'host' }, now).round!.data, w = ids.indexOf(v.turn), card = v.pool[0].i; P(w, { k: 'submit', payload: { card } }); if (i === 0) snap('Karte gewählt');
        const good = v.place === 'exact' ? rankPlaces(t, card).find(p => !v.at[p])! : validSlots(v.line.map((x: any) => x.value), t.items[card].value)[0], max = v.place === 'exact' ? -1 : v.line.length;
        const bad = v.place === 'exact' ? t.items.map((_, x) => x).find(x => !v.at[x] && !rankPlaces(t, card).includes(x)) ?? good : good === 0 ? max : 0;
        P(w, { k: 'submit', payload: { card, slot: i === 2 ? bad : good } }); if (i === 0) snap('Richtig gelegt'); if (i === 2) snap('Daneben'); H({ k: 'h.lock' }); if (i === 3) snap('Die Reihe wächst');
      }
      break;
    }
    case 'corridor': {
      snap('Aufgabe läuft');
      P(0, { k: 'submit', payload: { low: t.answer * 0.9, high: t.answer * 1.1 } }); P(1, { k: 'submit', payload: { low: t.answer * 0.2, high: t.answer * 3 } }); P(2, { k: 'submit', payload: { low: t.answer * 1.5, high: t.answer * 2 } });
      snap('Korridore abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'twist': {
      snap('Aufgabe läuft');
      P(0, { k: 'submit', payload: { answer: t.answer } }); P(1, { k: 'submit', payload: { answer: 'Irgendwas Falsches' } });
      snap('Antworten abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'vote': {
      snap('Aufgabe läuft');
      P(0, { k: 'submit', payload: { target: ids[1] } }); P(1, { k: 'submit', payload: { target: ids[2] } }); P(2, { k: 'submit', payload: { target: ids[1] } }); P(3, { k: 'submit', payload: { target: ids[1] } });
      snap('Stimmen abgegeben'); H({ k: 'h.lock' }); snap('Gesperrt'); break;
    }
    case 'link': {
      snap('Hinweis 1');
      P(0, { k: 'submit', payload: { answer: t.answer } });
      now += (clueSecs(t) + 1) * 1000; eng.tick(room, now); snap('Hinweis 2');
      now += (clueSecs(t) + 1) * 1000; eng.tick(room, now); snap('Hinweis 3');
      P(1, { k: 'submit', payload: { answer: t.accept[0] ?? t.answer } }); P(2, { k: 'submit', payload: { answer: 'Phantasiewort' } });
      now += (clueSecs(t) + 1) * 1000; eng.tick(room, now); snap('Hinweis 4');
      H({ k: 'h.lock' }); snap('Prüfung (Host)'); break;
    }
    case 'unique': {
      snap('Aufgabe läuft');
      const n = t.valid.map(v => v.name);
      P(0, { k: 'submit', payload: { answer: n[0] } }); P(1, { k: 'submit', payload: { answer: n[0] } }); P(2, { k: 'submit', payload: { answer: n[1] ?? n[0] } }); P(3, { k: 'submit', payload: { answer: 'Phantasiewort' } });
      H({ k: 'h.lock' }); snap('Antworten prüfen (Host)');
      for (const gr of (eng.buildView(room, { role: 'host' }, now).round?.data.groups ?? [])) if (gr.state === 'unknown') H({ k: 'h.review', groupKey: gr.key, decision: 'invalid' });   // Vorschau: Unbekanntes als ungültig werten
      break;
    }
  }
  H({ k: 'h.reveal' });
  snap('Auflösung');
  const result = room.round!.result!;
  const scores = NAMES.map((name, i) => {
    const es = (result.shown ?? result.entries).filter(e => e.pid === ids[i]);
    return { name, points: es.reduce((a, e) => a + e.delta, 0), label: es.map(e => e.label).join(' + ') || 'keine Abgabe' };
  });
  return { ok: true as const, problems: [], frames, scores, formula: FORMULAS[task.mode], sampleNames: SAMPLE_NAMES };
}
