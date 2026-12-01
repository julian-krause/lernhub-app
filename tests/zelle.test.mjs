// Python-Zellen (src/main/python.js, src/main/zelle.py, src/ui/js/zelle.js): ausführen in der Sandbox, Ergebnis in den
// Block schreiben, als Notebook-Zelle zeichnen, Rückmeldung für Claude. Ohne Electron, braucht die Python-Umgebung
// (~/Library/Application Support/Lernhub/python oder LERNHUB_PYTHON_UMGEBUNG). Aufruf: node tests/zelle.test.mjs
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { md } from '../src/ui/js/md.js';

const require = createRequire(import.meta.url);
const Py = require('../src/main/python.js');
let fehler = 0;
const check = (ok, text) => { console.log((ok ? '✓ ' : '✗ ') + text); if (!ok) { fehler++; process.exitCode = 1; } };

if (!Py.bereit()) { console.log('– Python-Umgebung fehlt (' + Py.UMGEBUNG + '), Test übersprungen'); process.exit(0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zelle-test-'));
const bilder = path.join(tmp, 'zellen'), kurs = path.join(tmp, 'kurs');
fs.mkdirSync(kurs); fs.writeFileSync(path.join(kurs, 'daten.csv'), 'x,y\n1,2\n2,4\n3,6\n');
Py.konfigurieren({ bilder });
const geheim = path.join(os.homedir(), '.lernhub-zelle-test-geheim');
fs.writeFileSync(geheim, 'GEHEIM');

const z = (code) => '```zelle\n' + code + '\n```';
try {
  const x = {
    text: 'Vorher **fett**.\n\n' + z('import pandas as pd\nimport matplotlib.pyplot as plt\ndf = pd.read_csv("daten.csv")\nprint("Summe:", df.y.sum())\nplt.plot(df.x, df.y)\ndf') + '\n\nDanach.',
    erklaerung: z('print(df.x.mean())  # Variablen aus der Zelle davor\nprint("<b>$&</b>")') + '\n' + z('1/0'),
    frage: 'ohne Zelle',
  };
  const r = await Py.zellenIn(x, ['text', 'frage', 'erklaerung'], { cwd: kurs });
  check(/^Vorher \*\*fett\*\*\.\n\n```zelle\n#@lauf:/.test(x.text) && x.text.endsWith('\n```\n\nDanach.') && x.frage === 'ohne Zelle', 'Ergebnis steht in der ersten Zeile des Blocks, Text drumherum bleibt');
  check(x.erklaerung.includes('print("<b>$&</b>")'), 'Code mit $& bleibt unverändert (kein Ersetzungsmuster)');
  const h = md(x.text);
  check(/class="bs-zelle"/.test(h) && /ausgeführt/.test(h) && /Summe: 12/.test(h) && !/#@lauf/.test(h), 'md: Zelle mit Status „ausgeführt“ und print-Ausgabe');
  check((h.match(/<tr>/g) || []).length === 4 && /<th>y<\/th>/.test(h), 'md: DataFrame als Tabelle (Kopf + 3 Zeilen)');
  const png = (h.match(/src="zellen\/([0-9a-f]{32}\.png)"/) || [])[1];
  check(!!png && fs.existsSync(path.join(bilder, png)) && fs.statSync(path.join(bilder, png)).size > 2000, 'matplotlib-Grafik als PNG im Zellen-Ordner, relativ verlinkt');
  const e = md(x.erklaerung);
  check(/2(\.0)?\n/.test(e) && e.includes('&lt;b&gt;$&amp;&lt;/b&gt;') && !e.includes('<b>$&'), 'Zellen einer Nachricht teilen Variablen, Ausgabe wird escaped');
  check(/bs-z-fehler/.test(e) && /ZeroDivisionError/.test(e) && /Fehler<\/span>/.test(e), 'Fehler: Traceback rot, Status „Fehler“');
  check(/^\[Python-Ausgabe deiner Zellen/.test(r) && /Summe: 12/.test(r) && /\[Tabelle 3 × 2\]/.test(r) && /\[Grafik: .*\.png\]/.test(r) && /ZeroDivisionError/.test(r) && /Korrigier das/.test(r), 'Rückmeldung für Claude: Text, Tabelle, Grafik-Pfad, Fehler');

  const y = { text: z(`print(open(${JSON.stringify(geheim)}).read())`) + z('import urllib.request\nurllib.request.urlopen("https://example.com", timeout=3)') + z(`open(${JSON.stringify(path.join(os.homedir(), '.lernhub-zelle-schreibtest'))}, "w")`) };
  await Py.zellenIn(y, ['text'], { cwd: kurs });
  const s = md(y.text);
  check(!s.includes('GEHEIM') && /PermissionError|Operation not permitted/.test(s), 'Sandbox: kein Lesen im Home-Ordner außerhalb des Kurses');
  check(/URLError|nodename|not permitted/.test(s.split('bs-zelle')[2] || ''), 'Sandbox: kein Netz');
  check(!fs.existsSync(path.join(os.homedir(), '.lernhub-zelle-schreibtest')), 'Sandbox: kein Schreiben außerhalb des Arbeitsordners');

  const v = { text: z('print(1)') + z('print(2)') + z('print(3)') + z('print(4)') };
  await Py.zellenIn(v, ['text'], { cwd: kurs });
  check(/höchstens 3 Zellen/.test(md(v.text)), 'höchstens 3 Zellen je Nachricht');

  const t0 = Date.now();
  const w = { text: z('import time\ntime.sleep(60)') };
  await Py.zellenIn(w, ['text'], { cwd: kurs });
  check(/länger als 30 s/.test(md(w.text)) && Date.now() - t0 < 40000, 'Zeitgrenze: hängende Zelle wird nach 30 s abgebrochen');

  check(/nicht ausgeführt/.test(md(z('print(1)'))) && !/bs-z-aus/.test(md(z('print(1)'))), 'Zelle ohne Ergebnis (eigene Nachricht): nur Code, „nicht ausgeführt“');
  check(/class="ueb-code"/.test(md('```python\nprint(1)\n```')), '```python bleibt reiner Code (wird nicht ausgeführt)');
  const { systemPrompt } = require('../src/main/lernen.js');
  check(systemPrompt({ kursName: 'K', lektion: { id: 'L1', title: 'T' }, budget: 20, maxSchritte: 6 }).includes('## Python-Zellen'), 'Systemprompt von Lernen erklärt die Zellen');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(geheim, { force: true });
}
console.log(fehler ? `\n${fehler} Fehler` : '\nAlles grün.');
