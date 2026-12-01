// Python-Zellen in Claudes Antworten (Lernen und Wiederholen): Claude schreibt einen Codeblock ```zelle, Lernhub führt
// ihn lokal aus und zeigt Code und Ergebnis wie eine Notebook-Zelle (Text, Tabellen, matplotlib-Grafiken).
//
//   - Ausgeführt wird im Hauptprozess, sobald Claudes Zug da ist, bevor die Nachricht erscheint. Alle Zellen einer
//     Nachricht laufen in einem Prozess (src/main/zelle.py) und teilen sich die Variablen; die nächste Nachricht
//     beginnt frisch.
//   - Das Ergebnis wandert in den Codeblock selbst (erste Zeile „#@lauf:<base64-JSON>“). So zeichnen Mac und iPhone
//     dieselbe Zelle aus dem gespeicherten Verlauf (src/ui/js/zelle.js), ohne Extra-Kanal. Grafiken liegen als PNG
//     in userData/zellen (Mac: app://ui/zellen/…, iPhone: /zellen/…).
//   - Claude sieht die Ausgabe vor dem Senden nicht. Mit der nächsten Nachricht des Lernenden bekommt es sie
//     (rueckmeldung), Grafiken als Pfad zum Ansehen mit Read.
//   - Sandbox (sandbox-exec): kein Netz, schreiben nur im eigenen Arbeitsordner, lesen nur Python, Kursordner und
//     Systemdateien. Höchstens 30 s je Nachricht.
//   - Python: eigene Umgebung mit numpy, pandas, matplotlib, seaborn, scipy, statsmodels, scikit-learn
//     (~/Library/Application Support/Lernhub/python, beim ersten Start über uv angelegt; LERNHUB_PYTHON_UMGEBUNG).
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const UMGEBUNG = process.env.LERNHUB_PYTHON_UMGEBUNG || path.join(os.homedir(), 'Library/Application Support/Lernhub/python');
const PY = path.join(UMGEBUNG, 'bin', 'python');
const PAKETE = ['numpy', 'pandas', 'matplotlib', 'seaborn', 'scipy', 'statsmodels', 'scikit-learn'];
const LAEUFER = path.join(__dirname, 'zelle.py');
const MPL = path.join(UMGEBUNG, 'mpl');             // Font-Cache von matplotlib, bleibt (sonst 4 s je Lauf)
const FRIST = 30000;
const MARKE = '#@lauf:';
const ZELLEN_MAX = 3;                       // Zellen je Nachricht, mehr laufen nicht
const BLOCK = /```zelle[ \t]*\n([\s\S]*?)\n?```/g;

let bilderOrdner = path.join(os.tmpdir(), 'lernhub-zellen');
let einrichtung = null;                     // laufendes Anlegen der Umgebung
let basis = null;                           // sys.base_prefix der Umgebung (für die Sandbox)

const echt = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const lauf = (bin, args, opt = {}) => new Promise((ok, nein) => execFile(bin, args, { timeout: 600000, maxBuffer: 1 << 24, ...opt },
  (e, out, err) => (e ? nein(Object.assign(e, { stderr: String(err) })) : ok(String(out)))));

function konfigurieren({ bilder }) {
  bilderOrdner = bilder;
  try { fs.mkdirSync(bilder, { recursive: true }); } catch { }
  aufraeumen();
}

// Grafiken älter als 45 Tage löschen (Sitzungen leben höchstens 30 Tage)
function aufraeumen() {
  try {
    const grenze = Date.now() - 45 * 86400000;
    for (const f of fs.readdirSync(bilderOrdner)) {
      const p = path.join(bilderOrdner, f);
      if (f.endsWith('.png') && fs.statSync(p).mtimeMs < grenze) fs.unlinkSync(p);
    }
  } catch { }
}

const bereit = () => fs.existsSync(PY);

// Umgebung anlegen: uv (schnell, holt auch ein passendes Python), sonst venv + pip mit dem System-Python
function einrichten() {
  if (bereit()) return Promise.resolve(true);
  if (einrichtung) return einrichtung;
  const uv = ['/opt/homebrew/bin/uv', path.join(os.homedir(), '.local/bin/uv'), '/usr/local/bin/uv'].find((p) => fs.existsSync(p));
  einrichtung = (async () => {
    fs.mkdirSync(path.dirname(UMGEBUNG), { recursive: true });
    if (uv) {
      await lauf(uv, ['venv', UMGEBUNG, '--python', '3.12', '-q']);
      await lauf(uv, ['pip', 'install', '-q', '--python', PY, ...PAKETE]);
    } else {
      await lauf('/usr/bin/python3', ['-m', 'venv', UMGEBUNG]);
      await lauf(PY, ['-m', 'pip', 'install', '-q', ...PAKETE]);
    }
    return true;
  })().catch((e) => { console.error('Python-Umgebung:', e.message); try { fs.rmSync(UMGEBUNG, { recursive: true, force: true }); } catch { } return false; })
    .finally(() => { einrichtung = null; });
  return einrichtung;
}

async function basisPfad() {
  if (basis) return basis;
  basis = echt((await lauf(PY, ['-c', 'import sys; print(sys.base_prefix)'], { timeout: 20000 })).trim());
  return basis;
}

const sbStr = (p) => JSON.stringify(p);
// Lesen: System, Python und Kursordner; schreiben: nur Arbeitsordner und Grafik-Ordner; kein Netz
function profil({ arbeit, lesen }) {
  const home = echt(os.homedir());
  const erlaubt = [...new Set([UMGEBUNG, basis, ...lesen, arbeit, bilderOrdner].filter(Boolean).map(echt))];
  return `(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath ${sbStr(arbeit)}) (subpath ${sbStr(echt(bilderOrdner))}) (subpath ${sbStr(echt(MPL))}) (regex #"^/dev/"))
(deny file-read* (subpath ${sbStr(home)}))
(allow file-read-metadata)
(allow file-read* ${erlaubt.map((p) => `(subpath ${sbStr(p)})`).join(' ')})
`;
}

// Zellen ausführen. → [{ teile, ok, ms }] je Zelle
async function ausfuehren(zellen, { cwd } = {}) {
  if (!zellen.length) return [];
  if (!bereit()) {
    const ok = await einrichten();
    if (!ok) return zellen.map(() => ({ ok: false, ms: 0, teile: [{ art: 'fehler', t: 'Python-Umgebung fehlt und ließ sich nicht anlegen (uv oder pip, Internet nötig).' }] }));
  }
  await basisPfad().catch(() => null);
  fs.mkdirSync(bilderOrdner, { recursive: true });
  fs.mkdirSync(MPL, { recursive: true });
  const arbeit = echt(fs.mkdtempSync(path.join(os.tmpdir(), 'lernhub-zelle-')));
  const ordner = cwd && fs.existsSync(cwd) ? cwd : arbeit;
  const env = {
    PATH: '/usr/bin:/bin', HOME: arbeit, TMPDIR: arbeit, MPLCONFIGDIR: MPL, LANG: 'de_DE.UTF-8',
    PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONNOUSERSITE: '1', OPENBLAS_NUM_THREADS: '2', OMP_NUM_THREADS: '2',
  };
  const args = ['-p', profil({ arbeit, lesen: [ordner, path.dirname(LAEUFER)] }), PY, '-I', LAEUFER];
  try {
    return await new Promise((ok) => {
      const kind = spawn('/usr/bin/sandbox-exec', args, { cwd: ordner, env, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', err = '', um = false;
      const timer = setTimeout(() => { um = true; kind.kill('SIGKILL'); }, FRIST);
      kind.stdout.on('data', (b) => { out += b; });
      kind.stderr.on('data', (b) => { err = (err + b).slice(-3000); });
      kind.on('error', (e) => { err = e.message; });
      kind.on('close', () => {
        clearTimeout(timer);
        let r = null;
        try { r = JSON.parse(out); } catch { }
        if (Array.isArray(r) && r.length === zellen.length) return ok(r);
        const text = um ? `Abgebrochen: Die Zellen liefen länger als ${FRIST / 1000} s.` : `Python ist abgestürzt.\n${err.trim().split('\n').slice(-4).join('\n')}`;
        ok(zellen.map((_, i) => (r && r[i]) || { ok: false, ms: 0, teile: [{ art: 'fehler', t: text }] }));
      });
      kind.stdin.end(JSON.stringify({ zellen, bilder: echt(bilderOrdner) }));
    });
  } finally { fs.rmSync(arbeit, { recursive: true, force: true }); }
}

const b64 = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');

// Alle ```zelle-Blöcke in den genannten Feldern von x ausführen (in dieser Reihenfolge, ein Prozess) und das
// Ergebnis in den Block schreiben. Gibt die Rückmeldung für Claudes nächsten Zug zurück ('' ohne Zellen).
async function zellenIn(x, felder, { cwd } = {}) {
  const fund = [];
  for (const f of felder) {
    if (typeof x[f] !== 'string') continue;
    for (const m of x[f].matchAll(BLOCK)) if (!m[1].startsWith(MARKE)) fund.push({ f, roh: m[0], code: m[1].replace(/\s+$/, '') });
  }
  if (!fund.length) return '';
  const laufen = fund.slice(0, ZELLEN_MAX);
  const erg = await ausfuehren(laufen.map((z) => z.code), { cwd });
  fund.forEach((z, i) => {
    const r = erg[i] || { ok: false, ms: 0, teile: [{ art: 'fehler', t: `Nicht ausgeführt: höchstens ${ZELLEN_MAX} Zellen je Nachricht.` }] };
    z.r = r;
    x[z.f] = x[z.f].replace(z.roh, () => '```zelle\n' + MARKE + b64(r) + '\n' + z.code + '\n```');
  });
  return rueckmeldung(fund);
}

function rueckmeldung(fund) {
  const kurz = (t, n) => (t.length > n ? t.slice(0, n) + ` … (${t.length - n} Zeichen mehr)` : t);
  const zeilen = fund.map((z, i) => {
    const teile = z.r.teile.map((t) => {
      if (t.art === 'text') return kurz(t.t.trimEnd(), 1500);
      if (t.art === 'fehler') return 'FEHLER:\n' + kurz(t.t.trimEnd(), 1200);
      if (t.art === 'bild') return `[Grafik: ${path.join(bilderOrdner, t.datei)}]`;
      if (t.art === 'tabelle') {
        const kopf = ['', ...t.spalten].join(' | ');
        const rumpf = t.zeilen.slice(0, 8).map((r, j) => [t.index[j], ...r].join(' | ')).join('\n');
        return `[Tabelle ${t.form[0]} × ${t.form[1]}]\n${kopf}\n${rumpf}${t.form[0] > 8 ? '\n…' : ''}`;
      }
      return '';
    }).filter(Boolean).join('\n');
    return `Zelle ${i + 1} (${z.r.ok ? 'ok' : 'mit Fehler'}):\n${teile || '(keine Ausgabe)'}`;
  });
  const fehler = fund.some((z) => !z.r.ok);
  return `[Python-Ausgabe deiner Zellen aus dem letzten Zug: Die App hat sie ausgeführt, er hat Code und Ausgabe gesehen. Nicht vom Lernenden geschrieben.]\n${zeilen.join('\n\n')}\n`
    + (fehler ? '[Eine Zelle endete mit Fehler: Korrigier das in deiner nächsten Nachricht kurz (mit einer neuen Zelle, wenn das Ergebnis für ihn wichtig ist).]\n' : '')
    + '[Wenn dein Text etwas anderes behauptet hat als diese Ausgabe, stell es in einem Satz richtig. Grafiken siehst du dir bei Bedarf mit Read an.]\n\n';
}

// Für die Prompts von Lernen und Wiederholen
const REGELN = `## Python-Zellen: die App führt deinen Code aus

Für Daten, Statistik und eigene Visualisierungen kannst du Python ausführen lassen. Du schreibst einen Codeblock mit der Sprache **zelle**; die App führt ihn aus, sobald deine Nachricht da ist, und zeigt Code und Ergebnis wie in einem Jupyter-Notebook:

\`\`\`zelle
import pandas as pd
df = pd.DataFrame({"Note": [1.3, 2.0, 2.7, 1.7, 3.3], "Lernzeit": [12, 8, 5, 10, 3]})
df.describe()
\`\`\`

- **Verfügbar:** Python 3.12 mit numpy, pandas, matplotlib, seaborn, scipy, statsmodels, scikit-learn. Ausgegeben wird, was print() schreibt, display(x), plt.show() und der letzte Ausdruck der Zelle (DataFrame und Series als Tabelle, bis 20 Zeilen). Grafiken mit matplotlib/seaborn erscheinen von selbst (Stil ist eingestellt; Achsen beschriften, Titel kurz).
- **Wann:** wenn er ein echtes Ergebnis sehen soll: Kennzahlen eines Datensatzes, eine Verteilung, eine Regression, ein Test mit p-Wert, eine Simulation, eine eigene Grafik, für die kein Baustein passt (Histogramm, Streudiagramm, Boxplot, Residuen). In Data-Science- und Statistik-Lektionen gern, sonst selten. Code, den er nur lesen und verstehen soll, bleibt \`\`\`python (wird nicht ausgeführt).
- **Du siehst die Ausgabe nicht, bevor er sie sieht.** Nenn im Text keine Zahlen, die erst die Zelle ausrechnet, außer du bist dir sicher (sonst: „Schau auf den Mittelwert in der Tabelle“). Mit seiner nächsten Nachricht bekommst du die echte Ausgabe und deutest sie dann.
- **Wo:** in text und erklaerung (Lernen) bzw. text, urteil und musterloesung (Wiederholen). In frage oder aufgabe nur, wenn die Ausgabe Material ist, mit dem er arbeitet, und nicht die Antwort verrät; nie in optionen, loesung oder kern. Eine Vorhersagefrage („Was gibt der Code aus?“) zeigt den Code als \`\`\`python, die Zelle mit dem echten Ergebnis kommt in die erklaerung.
- **Daten:** Arbeitsordner ist der Kursordner; Dateien dort liest du relativ (z. B. pd.read_csv("Übungen/Lösungen/…/students.csv"), mit Glob den Pfad vorher prüfen). Kleine Beispieldaten erzeugst du im Code (np.random.default_rng(42)). Kein Netz, keine Installationen, Schreiben nur in den Arbeitsordner der Zelle.
- **Klein halten:** höchstens ${ZELLEN_MAX} Zellen je Nachricht, je etwa 5 bis 25 Zeilen, Laufzeit wenige Sekunden (Grenze ${FRIST / 1000} s). Alle Zellen einer Nachricht teilen sich die Variablen; die nächste Nachricht beginnt frisch (Imports und Daten neu laden).`;

const bilder = () => bilderOrdner;

module.exports = { bilder, konfigurieren, einrichten, bereit, ausfuehren, zellenIn, rueckmeldung, REGELN, MARKE, UMGEBUNG };
