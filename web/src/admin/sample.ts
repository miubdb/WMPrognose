// Beispielinhalt für die Vorschau, solange beim Schreiben einer Frage noch etwas fehlt. Er wird nie gespeichert.
import type { Mode } from '../../../shared/types';
import { normalizeTask, validateTask } from '../../../shared/validate';

const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const L = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p} ${i + 1}`), quiz = () => [0, 1, 2].map(i => ({ q: `Frage ${i + 1}`, options: ['Antwort A', 'Antwort B', 'Antwort C', 'Antwort D'], correct: 0 }));
const S: Partial<Record<Mode, any>> = {
  geo: { prompt: 'Welcher Ort wird gesucht?', answer: { lat: 48.14, lon: 11.58, label: 'Name des Ortes' } }, rank: { prompt: 'Was soll sortiert werden?', topLabel: 'oben', bottomLabel: 'unten', items: L(5, 'Begriff').map(text => ({ text })) },
  match: { prompt: 'Was gehört zusammen?', pairs: [1, 2, 3, 4, 5, 6].map(i => ({ left: `Links ${i}`, right: `Rechts ${i}` })) }, estimate: { prompt: 'Deine Schätzfrage', unit: 'Einheit', answer: 100 }, corridor: { prompt: 'Deine Schätzfrage', unit: 'Einheit', answer: 100 },
  vote: { prompt: 'Wer von uns …?' }, pixel: { answer: 'Lösung', levels: [PX, PX, PX, PX, PX] }, duel: { prompt: 'Thema', questions: quiz() }, arena: { prompt: 'Thema', questions: quiz() }, timeline: { prompt: 'Wann war das?', answerYear: 2005, answerLabel: 'Ereignis', anchors: [1980, 1995, 2010, 2020].map((year, i) => ({ year, label: `Ereignis ${i + 1}` })) },
  panic: { prompt: 'Titel des Rätsels', code: '123', clues: L(4, 'Hinweis') }, impostor: { prompt: 'Thema', word: 'Wort' }, bluff: { prompt: 'Deine Frage', answer: 'Echte Antwort' }, twist: { twisted: 'Verdrehter Titel', answer: 'Original' }, link: { clues: L(4, 'Hinweis'), answer: 'Lösung' },
  unique: { prompt: 'Nenne ein …', valid: L(3, 'Antwort').map(name => ({ name, variants: [] })) }, hilo: { prompt: 'Was wird verglichen?', unit: 'Einheit', items: L(6, 'Karte').map((name, i) => ({ name, value: (i * 37) % 60 + 10 })) }, lineup: { prompt: 'Was wird eingeordnet?', items: L(6, 'Karte').map((name, i) => ({ name, value: i + 1 })) },
};
const empty = (v: any) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
function fill(v: any, d: any): any {
  if (empty(v)) return d; if (Array.isArray(v) && Array.isArray(d)) return v.map((x, i) => fill(x, d[i % d.length]));
  if (typeof v === 'object' && v && d && typeof d === 'object') return { ...v, ...Object.fromEntries(Object.keys(d).map(k => [k, fill(v[k], d[k])])) }; return v;
}
/** Mit Beispieltext aufgefüllte Fassung – oder null, wenn sich daraus keine gültige Frage machen lässt. */
export function sampleOf(task: any): any | null {
  const d = S[task.mode as Mode]; if (!d) return null;
  const t = fill(task, d); if (task.mode === 'lineup' && task.variant === 'rank') t.items = t.items.map((x: any, i: number) => ({ ...x, value: i + 1 }));
  return validateTask(normalizeTask(t)).length ? null : t;
}
