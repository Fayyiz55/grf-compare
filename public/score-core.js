/* score-core.js — pure scoring maths for GRF Compare: how close a curve is to
   a target, where it differs, and whether a blind test beat guessing.
   Works in the browser (ES module) and under node (test/score-core.test.mjs).

   The Harman preference formulas and their frequency grid are adapted from
   IEMunity (https://github.com/getnotroll-hub/iemunity), MIT License,
   Copyright (c) 2026 IEMunity, which follows AutoEq
   (https://github.com/jaakkopasanen/AutoEq), MIT License,
   Copyright (c) 2018-2022 Jaakko Pasanen. The full licence text that applies
   to the IEMunity parts is at the top of eq-core.js. */
import { valueOnGrid } from './fr-core.js';
import { matchRms } from './eq-core.js';

/* 0–100 at a glance: every dB of RMS error between 40 Hz and 10 kHz costs 8 */
export const fitScore = rms => Math.max(0, Math.round(100 - 8 * rms));

const HARMAN_GRID = [20, 21.2, 22.4, 23.6, 25, 26.5, 28, 30, 31.5, 33.5, 35.5, 37.5, 40, 42.5, 45, 47.5, 50, 53, 56, 60, 63, 67, 71, 75, 80, 85, 90, 95, 100, 106, 112, 118, 125, 132, 140, 150, 160, 170, 180, 190, 200, 212, 224, 236, 250, 265, 280, 300, 315, 335, 355, 375, 400, 425, 450, 475, 500, 530, 560, 600, 630, 670, 710, 750, 800, 850, 900, 950, 1000, 1060, 1120, 1180, 1250, 1320, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2120, 2240, 2360, 2500, 2650, 2800, 3000, 3150, 3350, 3550, 3750, 4000, 4250, 4500, 4750, 5000, 5300, 5600, 6000, 6300, 6700, 7100, 7500, 8000, 8500, 9000, 9500, 10000];

/* Harman's predicted listener preference (Olive et al.). Only meaningful
   against the matching Harman target; the caller decides that. */
export function harmanScore(vals, target, grid, kind) {
  const freqs = kind === 'over-ear' ? HARMAN_GRID.filter(f => f >= 50) : HARMAN_GRID;
  const at = f => valueOnGrid(vals, grid, f) - valueOnGrid(target, grid, f);
  const err = freqs.map(at), lx = freqs.map(Math.log), n = freqs.length;
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  const me = avg(err), mx = avg(lx);
  let ss = 0, cov = 0, vx = 0;
  for (let i = 0; i < n; i++) {
    ss += (err[i] - me) ** 2; cov += (lx[i] - mx) * (err[i] - me); vx += (lx[i] - mx) ** 2;
  }
  const sd = Math.sqrt(ss / (n - 1)), slope = Math.abs(cov / vx);
  if (kind === 'over-ear') return 114.490443008238 - 12.62 * sd - 15.5163857197367 * slope;
  const mid = at(500);
  const abs = avg(freqs.filter(f => f >= 40).map(f => Math.abs(at(f) - mid)));
  return 100.0795 - 8.5 * sd - 6.796 * slope - 3.475 * abs;
}

/* average difference per band in dB, after removing the overall level.
   `bands` is [[lo, hi], ...]; nothing above 10 kHz counts (coupler limits). */
export function bandDiffs(vals, target, grid, bands) {
  const d = grid.map((_, i) => vals[i] - target[i]);
  const mean = (lo, hi) => {
    let s = 0, n = 0;
    grid.forEach((f, i) => { if (f >= lo && f <= hi && Number.isFinite(d[i])) { s += d[i]; n++; } });
    return n ? s / n : NaN;
  };
  const level = mean(40, 10000);
  return bands.map(([lo, hi]) => mean(lo, Math.min(hi, 10000)) - level);
}

export function rankByFit(list, target, grid) {
  return list.map(x => ({ ...x, rms: matchRms(x.vals, target, grid) }))
    .filter(x => Number.isFinite(x.rms))
    .sort((a, b) => a.rms - b.rms);
}

/* every n-th item, so a capped scan still covers the whole list */
export function sampleEvenly(list, max) {
  if (list.length <= max) return list.slice();
  return Array.from({ length: max }, (_, i) => list[Math.floor(i * list.length / max)]);
}

/* chance of a result at least this lopsided from pure guessing (two-sided) */
export function guessOdds(k, n) {
  const p = i => { let c = 1; for (let j = 1; j <= i; j++) c *= (n - i + j) / j; return c / 2 ** n; };
  const pk = p(k);
  let sum = 0;
  for (let i = 0; i <= n; i++) if (p(i) <= pk * (1 + 1e-9)) sum += p(i);
  return Math.min(1, sum);
}

export function csvRow(cells) {
  return cells.map(c => {
    let s = String(c ?? '');
    if (/^[=+\-@]/.test(s) && !Number.isFinite(Number(s))) s = `'${s}`; // names come from reviewers' files: never a formula
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',');
}
