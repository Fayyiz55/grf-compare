import { buildGrid, interpToGrid } from '../public/fr-core.js';
import { fitScore, harmanScore, bandDiffs, rankByFit, sampleEvenly, guessOdds, csvRow } from '../public/score-core.js';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') { if (cond) { pass++; console.log(`PASS ${name}`); } else { fail++; console.error(`FAIL ${name} ${extra}`); } }
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const grid = buildGrid();
const on = pts => interpToGrid(pts, grid);

/* reference values: AutoEq's formula, computed separately (from IEMunity's
   test suite). The tolerance covers resampling to our grid. */
const curve = on([[20, 8], [100, 4], [500, 1], [1000, 0], [3000, 9], [10000, -4], [20000, -10]]);
const target = on([[20, 6], [100, 3], [500, 0], [1000, 1], [3000, 8], [10000, 0], [20000, -6]]);
ok('Harman in-ear score matches AutoEq', near(harmanScore(curve, target, grid, 'in-ear'), 81.3245, 0.15), harmanScore(curve, target, grid, 'in-ear'));
ok('Harman over-ear score matches AutoEq', near(harmanScore(curve, target, grid, 'over-ear'), 87.8023, 0.15), harmanScore(curve, target, grid, 'over-ear'));
ok('Harman score ignores overall level', near(harmanScore(curve.map(v => v + 40), target, grid, 'in-ear'), harmanScore(curve, target, grid, 'in-ear'), 1e-6));
ok('fit score runs from 100 down to 0', fitScore(0) === 100 && fitScore(2.5) === 80 && fitScore(99) === 0);

const bassy = grid.map(f => f < 100 ? 6 : 0), flat = grid.map(() => 0);
const d = bandDiffs(bassy.map(v => v + 20), flat, grid, [[20, 80], [300, 600], [6000, 20000]]);
ok('band differences find extra bass, whatever the level', d[0] > 4 && near(d[0] - d[1], 6, 0.01) && near(d[1], d[2], 0.01));
ok('nothing above 10 kHz counts', near(bandDiffs(grid.map(f => f > 10500 ? 50 : 0), flat, grid, [[6000, 20000]])[0], 0, 1e-9));

const r = rankByFit([{ n: 'far', vals: bassy }, { n: 'bad', vals: grid.map(() => NaN) }, { n: 'same', vals: flat.map(() => 9) }], flat, grid);
ok('ranking puts the closest first and drops empty data', r.map(x => x.n).join() === 'same,far' && near(r[0].rms, 0, 1e-9));
const s = sampleEvenly(Array.from({ length: 1000 }, (_, i) => i), 100);
ok('sampling is even, unique and capped', s.length === 100 && new Set(s).size === 100 && s[50] === 500 && sampleEvenly([1, 2], 5).length === 2);

ok('blind test odds', near(guessOdds(8, 8), 2 / 256, 1e-12) && near(guessOdds(0, 8), 2 / 256, 1e-12) && near(guessOdds(4, 8), 1, 1e-12) && near(guessOdds(9, 10), 22 / 1024, 1e-12));
ok('CSV quotes text and disarms formulas, but keeps negative numbers', csvRow(['a,"b"', '=1+1', -2.5, '-2.5']) === `"a,""b""",'=1+1,-2.5,-2.5`);

console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
