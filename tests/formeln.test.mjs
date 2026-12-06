// Formeln: $…$ und $$…$$ setzt md.js mit KaTeX, alles andere mit $ bleibt Text.
import assert from 'node:assert/strict';
import { md, inline } from '../src/ui/js/md.js';

const t = (name, fn) => { fn(); console.log('✓', name); };
t('$…$ im Satz wird gesetzt, ohne rohes $', () => {
  const h = inline('Die Spannweite ist $R = x_{(n)} - x_{(1)}$, also groß.');
  assert.match(h, /class="katex"/); assert.doesNotMatch(h, /\$/); assert.match(h, /also groß\./);
});
t('$$…$$ über mehrere Zeilen wird eine abgesetzte Formel', () => {
  const h = md('Interpolation:\n\n$$x_p = c_{j-1} +\n\\frac{p - F(c_{j-1})}{F(c_j) - F(c_{j-1})}$$\n\nWeiter.');
  assert.match(h, /katex-display/); assert.doesNotMatch(h, /\$/); assert.match(h, /mfrac/);
});
t('Geldbeträge mit $ bleiben Text', () => {
  assert.equal(inline('Kostet 5 $ oder 10 $.'), 'Kostet 5 $ oder 10 $.');
});
t('Code-Spans bleiben roh', () => {
  assert.equal(inline('`echo $HOME$`'), '<code>echo $HOME$</code>');
});
t('rechnung: „=“ in der Formel trennt nicht, das Ergebnis danach wird fett', () => {
  const h = md('```rechnung\nd_Q | $d_Q = x_{0{,}75} - x_{0{,}25}$ = 3325 €\n```');
  assert.match(h, /<b>3325 €<\/b>/); assert.doesNotMatch(h, /\$/);
});
t('fehlerhaftes LaTeX zeigt die Quelle statt abzustürzen', () => {
  assert.match(inline('$\\frac{1}{$'), /katex-error|\\frac/);
});
console.log('\nAlles grün.');
