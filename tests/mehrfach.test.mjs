// Mehrfachauswahl im Lernen: Schema, Speichern der Frage und Bewertung je Option (ohne Electron, ohne Claude).
// Aufruf: node tests/mehrfach.test.mjs
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const { Lernen, SCHEMA, systemPrompt } = require('../src/main/lernen.js');

let fehler = 0;
const check = (ok, text) => { console.log((ok ? '✓ ' : '✗ ') + text); if (!ok) fehler++; };
const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lernhub-mehrfach-'));
const L = new Lernen({ ordner, beiStand: () => {} });
const auftraege = [];
L.zug = (s, a) => { auftraege.push(a); };
L.speichern = () => {};

function sitzung() {
  const s = { id: 'x' + Math.random(), ws: '/ws-' + Math.random(), kurs: 'k', kursName: 'K', lektion: { id: 'L1', title: 'T' }, start: Date.now(),
    verlauf: [], plan: [], schritt: 1, maxSchritte: 5, budget: 20, stat: { fragen: 0, punkte: 0, gestellt: 0, vorhersagen: 0 }, zustand: 'wartet' };
  L.sitzungen.set(s.ws, s);
  return s;
}
const frage = (extra) => ({ art: 'frage', text: 'Unterricht', schritt: 1, rolle: 'pruefung', frage: 'Welche Aussagen treffen zu?',
  optionen: ['A1', 'B1', 'C1', 'D1'], erklaerung: 'E', ...extra });

check(SCHEMA.properties.mehrfach && SCHEMA.properties.richtige, 'Schema kennt mehrfach und richtige');
check(/Mehrfachauswahl/.test(systemPrompt({ kursName: 'K', lektion: { id: 'L1', title: 'T' }, budget: 20, maxSchritte: 5 })), 'Systemprompt erklärt die Mehrfachauswahl');

// Frage speichern
let s = sitzung();
L.verarbeiten(s, frage({ mehrfach: true, richtige: [2, 0, 2, 9] }));
let q = L.offeneFrage(s);
check(q && q.mehrfach === true && JSON.stringify(q.richtig) === '[0,2]' && !q.frei, 'Mehrfachfrage: richtig = sortierte, gültige Indizes ohne Doppelte');
check(!('richtig' in L.sicht(s).verlauf.find((v) => v.art === 'frage')), 'Sicht für die Oberfläche: Lösung verborgen, solange offen');

// alle vier zutreffend wäre keine Mehrfachauswahl, leer auch nicht → fällt auf richtig zurück
s = sitzung(); L.verarbeiten(s, frage({ mehrfach: true, richtige: [0, 1, 2, 3], richtig: 1 }));
check(!L.offeneFrage(s).mehrfach && L.offeneFrage(s).richtig === 1, 'alle vier „zutreffend“: wird zur normalen Auswahlfrage');
s = sitzung(); L.verarbeiten(s, frage({ richtig: 3 }));
check(!L.offeneFrage(s).mehrfach && L.offeneFrage(s).richtig === 3, 'ohne mehrfach: normale Auswahlfrage wie bisher');

// Bewertung
function antwort(wahl) {
  const s = sitzung();
  L.verarbeiten(s, frage({ mehrfach: true, richtige: [0, 2] }));
  const r = L.senden(s.ws, 'antwort', { wahl, sicherheit: 'sicher' });
  return { r, s, q: s.verlauf.find((v) => v.art === 'frage'), a: auftraege.at(-1) };
}
let x = antwort([2, 0]);
check(x.r.ok && x.q.urteil === 'richtig' && x.q.korrekt && x.s.stat.punkte === 1 && x.q.aufgedeckt, 'alle richtig zugeordnet → richtig, 1 Punkt');
check(/Mehrfachauswahl/.test(x.a) && /A\) „A1“, C\) „C1“/.test(x.a) && /RICHTIG/.test(x.a), 'Claude bekommt Wahl, zutreffende Optionen und Urteil');
x = antwort([0]);
check(x.q.urteil === 'teils' && x.s.stat.punkte === 0.5 && x.s.stat.fragen === 1, 'eine richtige vergessen → teils, halber Punkt');
x = antwort([0, 1, 2]);
check(x.q.urteil === 'teils', 'eine falsche dazu → teils');
x = antwort([0, 1, 2, 3]);
check(x.q.urteil === 'falsch' && x.s.stat.punkte === 0 && x.q.korrekt === false, 'alles angekreuzt (zwei falsch) → falsch');
x = antwort([1, 3]);
check(x.q.urteil === 'falsch', 'genau daneben → falsch');
x = antwort([]);
check(!x.r.ok && !x.q.beantwortet, 'ohne Auswahl: nicht abschicken');
x = antwort(2);
check(x.r.ok && x.q.urteil === 'teils' && JSON.stringify(x.q.antwort.wahl) === '[2]', 'einzelne Zahl als Wahl geht auch (eine Option gewählt)');

// Vorhersage: zählt nicht, bleibt verdeckt
s = sitzung(); L.verarbeiten(s, frage({ rolle: 'vorhersage', mehrfach: true, richtige: [1] }));
L.senden(s.ws, 'antwort', { wahl: [1] });
q = s.verlauf.find((v) => v.art === 'frage');
check(s.stat.fragen === 0 && !q.aufgedeckt && /lös es auf/.test(auftraege.at(-1)), 'Vorhersage als Mehrfachauswahl: zählt nicht, Claude löst auf');

fs.rmSync(ordner, { recursive: true, force: true });
console.log(fehler ? `\n${fehler} Fehler` : '\nAlles grün');
process.exit(fehler ? 1 : 0);
