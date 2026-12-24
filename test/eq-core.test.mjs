import { readFileSync } from 'node:fs';
import { buildGrid, parseTsv, interpToGrid } from '../public/fr-core.js';
import {
  biquad, eqResponse, preampFor, autoEq, matchRms, sanitizeFilters,
  packFilters, unpackFilters, parseEq, EXPORTS, MAX_FILTERS,
} from '../public/eq-core.js';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') { if (cond) { pass++; console.log(`PASS ${name}`); } else { fail++; console.error(`FAIL ${name} ${extra}`); } }
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const F = (type, freq, gain, q, on = true) => ({ type, freq, gain, q, on });
const at = (f, hz) => eqResponse([f], [hz])[0];
const throws = fn => { try { fn(); return false; } catch { return true; } };

/* filter shapes */
ok('PK reaches its gain at centre, flat far away', near(at(F('PK', 1000, 6, 1.41), 1000), 6, 0.01) && near(at(F('PK', 1000, 6, 1.41), 30), 0, 0.1));
ok('low shelf lifts lows only', near(at(F('LSQ', 200, 6, 0.7), 20), 6, 0.2) && near(at(F('LSQ', 200, 6, 0.7), 10000), 0, 0.05));
ok('low shelf is at half gain at its corner', near(at(F('LSQ', 200, 6, 0.7), 200), 3, 0.05));
ok('high shelf lifts highs only', near(at(F('HSQ', 5000, -5, 0.7), 19000), -5, 0.3) && near(at(F('HSQ', 5000, -5, 0.7), 50), 0, 0.05));
ok('high shelf is at half gain at its corner', near(at(F('HSQ', 5000, 6, 0.7), 5000), 3, 0.05));
ok('LP/HP are -3 dB at the corner', near(at(F('LP', 1000, 0, Math.SQRT1_2), 1000), -3.01, 0.02) && near(at(F('HP', 1000, 0, Math.SQRT1_2), 1000), -3.01, 0.02));
ok('LP cuts highs, HP cuts lows', at(F('LP', 1000, 0, 0.71), 8000) < -30 && at(F('HP', 1000, 0, 0.71), 100) < -30);
ok('notch cuts its centre', at(F('NO', 1000, 0, 5), 1000) < -60);
ok('biquad stays finite at the band edges', [20, 20000].every(f => biquad(F('PK', f, 20, 0.1)).every(Number.isFinite)));
ok('switched-off filters do nothing', at(F('PK', 1000, 6, 1, false), 1000) === 0);

/* preamp */
ok('preamp cancels the largest boost', near(preampFor([F('PK', 1000, 6, 1.41)]), -6, 0.11));
ok('preamp is 0 for cuts and empty lists', Object.is(preampFor([F('PK', 1000, -6, 1)]), 0) && Object.is(preampFor([]), 0));

/* AutoEQ on a real measurement */
const grid = buildGrid();
const kasier = interpToGrid(parseTsv(readFileSync(new URL('./fixtures-kasier-l.txt', import.meta.url), 'utf8')), grid);
const flatTilt = grid.map(f => -0.8 * Math.log2(f / 1000) + 9 * Math.exp(-((Math.log2(f / 2900)) ** 2) / 0.9));
const eqd = fs => { const r = eqResponse(fs, grid); return kasier.map((v, i) => v + r[i]); };
const before = matchRms(kasier, flatTilt, grid);
const t0 = performance.now();
const fit = autoEq(kasier, flatTilt, grid, { maxFilters: 8 });
const ms = performance.now() - t0;
const after = matchRms(eqd(fit), flatTilt, grid);
ok('AutoEQ at least halves the error', after < before / 2, `${before} -> ${after}`);
ok('AutoEQ respects filter count and gain limit', (() => { const r = autoEq(kasier, flatTilt, grid, { maxFilters: 3, gainMax: 4 }); return r.length <= 3 && r.every(f => Math.abs(f.gain) <= 4); })());
ok('AutoEQ respects the upper frequency limit', autoEq(kasier, flatTilt, grid, { freqMax: 6000 }).every(f => f.freq <= 6000));
ok('AutoEQ keeps peaks a quarter octave apart', (() => {
  const pk = autoEq(kasier, flatTilt, grid, { maxFilters: 15 }).filter(f => f.type === 'PK').map(f => Math.log2(f.freq));
  return pk.every((v, i) => !i || v - pk[i - 1] > 0.24);
})());
ok('AutoEQ ignores overall level', JSON.stringify(autoEq(kasier.map(v => v + 30), flatTilt, grid)) === JSON.stringify(fit));
ok('AutoEQ returns nothing for a perfect match', autoEq(kasier, kasier, grid).length === 0);
ok('AutoEQ is fast enough for a phone', ms < 1500, `${ms} ms`);
console.log(`     (RMS ${before.toFixed(2)} -> ${after.toFixed(2)} dB in ${ms.toFixed(0)} ms)`);

/* formats */
const list = [F('LSQ', 105, 4, 0.7), F('PK', 1234, -2.5, 1.41), F('HSQ', 8000, -3, 0.7), F('LP', 15000, 0, 0.7), F('PK', 500, 1, 1, false)];
const out = id => EXPORTS.find(e => e.id === id).build(list);
ok('APO export uses LSC/HSC/LPQ names', /LSC/.test(out('apo')) && /HSC/.test(out('apo')) && /LPQ Fc 15000 Hz Q/.test(out('apo')) && !/LSQ|HSQ/.test(out('apo')));
ok('squig export keeps LSQ/HSQ names', /LSQ/.test(out('squig')) && /HSQ/.test(out('squig')));
ok('switched-off filters are not exported', out('apo').match(/^Filter/gm).length === 4);
for (const id of ['apo', 'squig']) ok(`${id} export imports back unchanged`, JSON.stringify(parseEq(out(id)).filters) === JSON.stringify(list.slice(0, 4)));
const g = out('graphic').replace('GraphicEQ: ', '').trim().split('; ').map(p => p.split(' ').map(Number));
ok('GraphicEQ has 127 rising bands that never exceed 0 dB', g.length === 127 && g.every(([f, v], i) => v <= 0 && (!i || f > g[i - 1][0])));
const back = parseEq(out('graphic')).filters;
ok('GraphicEQ import recovers the curve', matchRms(eqResponse(back, grid), eqResponse(list, grid), grid) < 0.5);

/* foreign and hostile input */
const apo = parseEq('Preamp: -6 dB\r\nFilter: ON PK Fc 100 Hz Gain -2 dB BW Oct 1\r\nFilter 2: OFF HPQ Fc 30 Hz Q 0.7\r\nFilter 3: ON None\r\nFilter 4: ON PK Fc 1,500 Hz Gain 3 dB Q 2');
ok('unnumbered, BW Oct, OFF, None and 1,500 Hz lines', apo.filters.length === 3 && near(apo.filters[0].q, 1.41, 0.01) && !apo.filters[1].on && apo.filters[2].freq === 1500 && apo.skipped === 0);
const ear = parseEq('Filter 1: ON PK Fc 100 Hz Gain 2 dB Q 1\nChannel: L\nFilter 2: ON PK Fc 200 Hz Gain 2 dB Q 1\nChannel: all\nFilter 3: ON PK Fc 300 Hz Gain 2 dB Q 1');
ok('per-ear filters are skipped and counted', ear.filters.length === 2 && ear.skipped === 1);
ok('JSON import', parseEq('{"filters":[{"type":"peaking","frequency":900,"gain":2,"Q":3},{"type":"??","freq":1}]}').skipped === 1);
ok('unreadable input throws', ['', 'hello', '{', '[]', 'GraphicEQ: 20 1', 'null'].every(s => throws(() => parseEq(s))));
ok('sanitize clamps values and drops junk', (() => {
  const r = sanitizeFilters([{ type: 'PK', freq: 1e9, gain: 999, q: -1 }, null, 3, { type: 'PK', freq: 'x' }, { type: '<img>', freq: 100 }]);
  return r.length === 1 && r[0].freq === 20000 && r[0].gain === 20 && r[0].q === 1.41;
})());
ok('sanitize caps the filter count', sanitizeFilters(Array(500).fill(F('PK', 1000, 1, 1))).length === MAX_FILTERS);
ok('share form round-trips', JSON.stringify(unpackFilters(JSON.parse(JSON.stringify(packFilters(list))))) === JSON.stringify(list));
ok('share form survives junk', unpackFilters('x').length === 0 && unpackFilters([1, null, {}]).length === 0);

console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
