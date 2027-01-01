import { Dialog } from './ui';

/** Erste Schritte: einmal beim allerersten Start, danach über die Einstellungen. */
export function Help({ online, onClose }: { online: boolean; onClose: () => void }) {
  return <Dialog title="Erste Schritte" wide onClose={onClose} actions={<button className="btn primary" onClick={onClose}>Verstanden</button>}>
    {online ? <ol className="helpsteps"><li><b>Abend vorbereiten.</b> Mit dem Schnellstart, aus einer Vorlage oder von Hand.</li><li><b>Herunterladen.</b> Auf der Startseite „Für den Laptop herunterladen“.</li><li><b>Am Laptop einlesen.</b> Dort unter Einstellungen, Sicherung, „Datei einlesen“.</li></ol>
      : <ol className="helpsteps"><li><b>Fernseher anschließen.</b> Unter Einstellungen, „Fernseher einrichten“ steht, wie es geht. Ein Testbild zeigt, ob alles passt.</li><li><b>Spieleabend starten.</b> Auf der Startseite auf „Spieleabend starten“ tippen und den Raum öffnen.</li><li><b>Bild auf den Fernseher bringen.</b> Die Adresse dafür steht nach dem Öffnen des Raums beim Showmaster.</li><li><b>Mitspieler einladen.</b> Alle verbinden sich mit demselben WLAN und scannen den Code auf dem Fernseher. Ein Passwort brauchen sie nicht.</li><li><b>Loslegen.</b> Der goldene Knopf beim Showmaster führt Schritt für Schritt durch den Abend.</li></ol>}
    <h3>Eigene Abende</h3><p>„Erstellen“ stellt aus den vorhandenen Fragen einen passenden Abend zusammen. Du kannst danach alles ändern. Gespeichert wird von selbst.</p>
    {!online && <><h3>Nach dem Abend</h3><p>Unter „Gespielte Abende“ den Abend öffnen und einmal bestätigen, wer wirklich mitgespielt hat. Danach zeigen grüne, gelbe und rote Zeichen bei jeder Frage, ob sie für alle neu ist, einzelne sie kennen oder alle sie kennen.</p></>}
    {!online && <p className="mut">Alle Daten liegen nur auf diesem Computer.</p>}</Dialog>;
}
