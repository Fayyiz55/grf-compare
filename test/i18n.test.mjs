/* Every text in the interface must have a Malay translation with the same
   placeholders. Run: node test/i18n.test.mjs */
import { readFileSync } from 'node:fs';
import { MS, translate } from '../public/i18n.js';

let bad = 0;
const check = (ok, msg) => { if (!ok) { bad++; console.error('FAIL ' + msg); } };
const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const holes = s => (s.match(/\{\w+\}/g) || []).sort().join();

for (const [en, ms] of Object.entries(MS)) check(ms && holes(en) === holes(ms), `placeholders differ: ${en}`);

/* texts passed to t() in code, including both sides of a ?: */
let used = 0;
for (const f of ['app.js', 'eq-panel.js', 'match-panel.js', 'listen.js', 'dongle.js']) {
  for (const m of read(f).matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) { used++; check(m[1] in MS, `${f}: ${m[1]}`); }
}
/* import errors are translated where they are shown */
for (const m of read('eq-core.js').matchAll(/new Error\('((?:[^'\\]|\\.)*)'\)/g)) { used++; check(m[1] in MS, `eq-core.js: ${m[1]}`); }

/* fixed text in index.html, except names, numbers and units */
const same = /^(GRF|Compare|GRF Compare needs.*|[\d\s.×+−-]*|☰|—|#|HZ|DB|Q|EQ|AUTOEQ|BM|711|5128|[\d.]+ K?HZ|Filter 1: ON PK.*|IEM)$/;
const body = read('index.html').split('<body')[1].replace(/<!--[^]*?-->|<script[^]*?<\/script>/g, '');
const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const texts = [...body.replace(/^[^>]*>/, '').matchAll(/>([^<]+)</g)].map(m => m[1])
  .concat([...body.matchAll(/(?:placeholder|title|aria-label)="([^"]*)"/g)].map(m => m[1]));
for (const s of texts.map(decode)) if (!same.test(s)) { used++; check(s in MS, `index.html: ${s}`); }

check(translate('ms', '{n} SHOWN', { n: 0 }) === '0 DIPAPAR', 'fills placeholders');
check(translate('en', '{n} SHOWN', { n: 3 }) === '3 SHOWN', 'English');
check(translate('ms', 'NOT TRANSLATED') === 'NOT TRANSLATED', 'falls back to English');
console.log(bad ? `${bad} i18n problems` : `ok i18n: ${used} texts, ${Object.keys(MS).length} translations`);
process.exit(bad ? 1 : 0);
