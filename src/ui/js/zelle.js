// Python-Zelle zeichnen (```zelle in Claudes Antworten, ausgeführt im Hauptprozess: src/main/python.js).
// Die erste Zeile des Blocks trägt das Ergebnis („#@lauf:<base64-JSON>“), darunter steht der Code. Ohne diese Zeile
// wurde die Zelle nicht ausgeführt (eigene Nachricht, alter Verlauf) und zeigt nur den Code.
// Ohne DOM: Mac (md.js) und iPhone (/js/zelle.js) zeichnen dieselbe Zelle. Grafiken: relative Adresse zellen/<datei>.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MARKE = '#@lauf:';

function lesen(b64) {
  try {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

const dauer = (ms) => (ms >= 1000 ? `${(ms / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s` : `${Math.max(1, ms)} ms`);

function tabelle(t) {
  const kopf = `<tr><th></th>${t.spalten.map((s) => `<th>${esc(s)}</th>`).join('')}${t.mehrSpalten ? '<th>…</th>' : ''}</tr>`;
  const zeilen = t.zeilen.map((r, i) => `<tr><th>${esc(t.index[i])}</th>${r.map((v) => `<td>${esc(v)}</td>`).join('')}${t.mehrSpalten ? '<td>…</td>' : ''}</tr>`).join('');
  const mehr = t.mehrZeilen || t.mehrSpalten ? `<div class="bs-z-form">${t.form[0]} Zeilen × ${t.form[1]} Spalten</div>` : '';
  return `<div class="bs-z-tabwrap"><table class="bs-z-tab">${kopf}${zeilen}</table></div>${mehr}`;
}

function teil(t) {
  if (t.art === 'text') return `<pre class="bs-z-text">${esc(t.t.replace(/\n+$/, ''))}</pre>`;
  if (t.art === 'fehler') return `<pre class="bs-z-text bs-z-fehler">${esc(t.t.replace(/\n+$/, ''))}</pre>`;
  if (t.art === 'tabelle' && Array.isArray(t.zeilen)) return tabelle(t);
  if (t.art === 'bild' && /^[0-9a-f]{32}\.png$/.test(t.datei)) return `<img class="bs-z-bild" src="zellen/${t.datei}" alt="Grafik aus der Python-Zelle" loading="lazy">`;
  return '';
}

export function zelle(inhalt) {
  const z = String(inhalt || '').split('\n');
  const r = z[0].startsWith(MARKE) ? lesen(z[0].slice(MARKE.length).trim()) : null;
  const code = (z[0].startsWith(MARKE) ? z.slice(1) : z).join('\n').replace(/\n+$/, '');
  const status = !r ? '<span class="bs-z-st">nicht ausgeführt</span>'
    : r.ok ? `<span class="bs-z-st bs-z-ok">ausgeführt · ${dauer(r.ms || 0)}</span>` : '<span class="bs-z-st bs-z-bad">Fehler</span>';
  const aus = r && Array.isArray(r.teile) ? r.teile.map(teil).join('') : '';
  return `<div class="bs-zelle"><details class="bs-z-code" open><summary><span class="bs-z-py">Python</span>${status}</summary>`
    + `<pre>${esc(code)}</pre></details>${aus ? `<div class="bs-z-aus">${aus}</div>` : ''}</div>`;
}
