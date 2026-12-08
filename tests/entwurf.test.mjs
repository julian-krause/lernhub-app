// „Deine Gedanken“ darf nie verschwinden: Text tippen, dann alles, was beim Wechsel in eine andere App und zurück
// passiert (Fenster versteckt und wieder da, Fokus, neue Daten, Stand der Sitzung), und der Text steht noch da.
// Aufruf: node tests/entwurf.test.mjs
import { _electron as electron } from 'playwright-core';
import path from 'path';
import { bereiten, check, willkommenZu } from './umgebung.mjs';

const U = bereiten();
U.env.LERNHUB_CLAUDE = path.resolve('tests/lernen-attrappe.mjs');
U.env.LERNEN_ATTRAPPE_LOG = path.join(U.T, 'attrappe.jsonl');
const app = await electron.launch({ args: ['.'], env: U.env });
const win = await app.firstWindow();
const senden = (kanal) => app.evaluate(({ BrowserWindow }, k) => BrowserWindow.getAllWindows()[0].webContents.send(k), kanal);
const feld = () => win.$eval('#lrn-text', (t) => t.value).catch(() => '(kein Feld)');
const TEXT = 'Ich glaube, HEAD zeigt auf den Branch, weil';

try {
  await win.waitForSelector('.title', { timeout: 30000 });
  await willkommenZu(win);
  await win.click(`.side-item[data-nav="kurs:${U.slug}"]`);
  await win.click(`#modus-lernen [data-lernen="kurs|${U.kurs}"]`);
  await win.waitForSelector('.lrn-frage.offen', { timeout: 20000 });
  await win.click('#lrn-text');
  await win.keyboard.type(TEXT);
  check(await feld() === TEXT, 'Gedanken getippt');

  // andere App: Fenster versteckt, wieder da (visibilitychange, die Lektionsuhr meldet sich)
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.hide(); });
  await new Promise((r) => setTimeout(r, 1500));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  await new Promise((r) => setTimeout(r, 1500));
  check(await feld() === TEXT, 'nach Verstecken und Zurückholen steht der Text noch da: ' + JSON.stringify(await feld()));

  // zurück in die App nach mehr als 30 s: Fokus lädt die Daten neu; dazu neue Daten von außen (Sync, Roadmap)
  await win.evaluate(() => { const r = Date.now; Date.now = () => r() + 60000; });
  await senden('fenster:fokus');
  await new Promise((r) => setTimeout(r, 1500));
  check(await feld() === TEXT, 'nach Fokus mit Neuladen steht der Text noch da: ' + JSON.stringify(await feld()));
  await senden('daten:geaendert');
  await new Promise((r) => setTimeout(r, 1500));
  check(await feld() === TEXT, 'nach „Daten geändert“ steht der Text noch da: ' + JSON.stringify(await feld()));

  // Cursor und Fokus bleiben im Feld, Weitertippen hängt an
  await win.keyboard.type(' er symbolisch ist.');
  check(await feld() === TEXT + ' er symbolisch ist.', 'Weitertippen nach dem Neuladen hängt an, statt woanders zu landen: ' + JSON.stringify(await feld()));
} finally {
  await app.close();
}
console.log(process.exitCode ? '\nNicht alles grün.' : '\nAlles grün.');
