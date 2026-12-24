/* eq-core.js — pure EQ maths and EQ file formats for GRF Compare.
   Works in the browser (ES module) and under node (test/eq-core.test.mjs).

   A filter is {type, freq, gain, q, on}. Types: PK peak, LSQ low shelf,
   HSQ high shelf, LP low-pass, HP high-pass, NO notch.

   The biquad formulas, the EQ text/GraphicEQ formats and the greedy first
   stage of autoEq() are adapted from IEMunity
   (https://github.com/getnotroll-hub/iemunity), used under this licence:

   MIT License

   Copyright (c) 2026 IEMunity

   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files (the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions:

   The above copyright notice and this permission notice shall be included in all
   copies or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   SOFTWARE. */

export const FS = 48000;
export const FILTER_TYPES = ['PK', 'LSQ', 'HSQ', 'LP', 'HP', 'NO'];
export const MAX_FILTERS = 32;
export const LIMITS = { freq: [20, 20000], gain: [-20, 20], q: [0.1, 20] };

export const hasGain = type => type === 'PK' || type === 'LSQ' || type === 'HSQ';
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const round = (v, step) => Math.round(v / step) * step;

/* ---------------- filter response ---------------- */

/* RBJ biquad, normalized: [b0, b1, b2, a1, a2] */
export function biquad({ type, freq, gain, q }, fs = FS) {
  const A = Math.pow(10, gain / 40);
  const w = 2 * Math.PI * Math.min(freq, fs / 2 - 1) / fs;
  const c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'PK') {
    b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A;
    a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A;
  } else if (type === 'LSQ' || type === 'HSQ') {
    const s = type === 'LSQ' ? 1 : -1; // the high shelf mirrors the low shelf
    const r = 2 * Math.sqrt(A) * al;
    b0 = A * (A + 1 - s * (A - 1) * c + r);
    b1 = s * 2 * A * (A - 1 - s * (A + 1) * c);
    b2 = A * (A + 1 - s * (A - 1) * c - r);
    a0 = A + 1 + s * (A - 1) * c + r;
    a1 = s * -2 * (A - 1 + s * (A + 1) * c);
    a2 = A + 1 + s * (A - 1) * c - r;
  } else {
    a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
    if (type === 'LP') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; }
    else if (type === 'HP') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); }
    else { b0 = b2 = 1; b1 = -2 * c; }
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/* trig terms per frequency, so evaluating many filters on one grid is cheap */
function prepare(freqs, fs = FS) {
  return freqs.map(f => {
    const w = 2 * Math.PI * f / fs;
    return [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)];
  });
}
function filterDb(filter, trig) {
  const [b0, b1, b2, a1, a2] = biquad(filter);
  return trig.map(([c, s, c2, s2]) => {
    const nr = b0 + b1 * c + b2 * c2, ni = b1 * s + b2 * s2;
    const dr = 1 + a1 * c + a2 * c2, di = a1 * s + a2 * s2;
    return 10 * Math.log10(Math.max(1e-12, (nr * nr + ni * ni) / (dr * dr + di * di)));
  });
}

/* dB change of the whole filter list at each frequency */
export function eqResponse(filters, freqs) {
  const trig = prepare(freqs);
  const out = new Array(freqs.length).fill(0);
  for (const f of filters) {
    if (!f.on) continue;
    filterDb(f, trig).forEach((v, i) => { out[i] += v; });
  }
  return out;
}

const PEAK_GRID = Array.from({ length: 400 }, (_, i) => 20 * Math.pow(1000, i / 399));
/* negative gain that keeps the loudest boost at or below 0 dB */
export function preampFor(filters) {
  const peak = Math.max(0, ...eqResponse(filters, PEAK_GRID));
  return peak < 0.05 ? 0 : -Math.ceil(peak * 10) / 10;
}

/* ---------------- match to a target ---------------- */

/* RMS distance between two curves on the same grid, 40 Hz – 10 kHz, ignoring
   overall level (volume is not tuning) */
export function matchRms(vals, target, grid, lo = 40, hi = 10000) {
  const d = [];
  for (let i = 0; i < grid.length; i++) {
    const v = vals[i] - target[i];
    if (grid[i] >= lo && grid[i] <= hi && Number.isFinite(v)) d.push(v);
  }
  if (!d.length) return NaN;
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  return Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
}

/* Fit filters that move `vals` onto `target` (dB arrays on `grid`).
   Stage 1 places filters one at a time where the remaining error is largest.
   Stage 2 then tunes every filter together, because the best single filter
   is rarely the best member of a set. */
export function autoEq(vals, target, grid, opts = {}) {
  const { maxFilters = 8, freqMin = 20, freqMax = 10000, gainMax = 12, gainMin = -gainMax, types = ['PK', 'LSQ', 'HSQ'], qMax = 6 } = opts;
  const starts = [['PK', 0.6], ['PK', 1], ['PK', 1.8], ['PK', 3], ['PK', 5], ['LSQ', 0.7], ['HSQ', 0.7]].filter(([type]) => types.includes(type));

  /* ~12 points per octave is finer than any filter allowed here */
  const freqs = [], start = [];
  const step = Math.max(1, Math.round(1 / Math.log2(grid[1] / grid[0]) / 12));
  for (let i = 0; i < grid.length; i += step) {
    const v = vals[i] - target[i];
    if (grid[i] < freqMin || grid[i] > freqMax || !Number.isFinite(v)) continue;
    freqs.push(grid[i]); start.push(v);
  }
  if (freqs.length < 8) return [];
  const trig = prepare(freqs);
  /* coupler data gets unreliable in the top octave: weigh it less */
  const wt = freqs.map(f => f > 8000 ? 0.5 : 1);
  const wsum = wt.reduce((a, b) => a + b, 0);

  const mean = r => r.reduce((a, v, i) => a + v * wt[i], 0) / wsum;
  const cost = r => {
    const m = mean(r);
    let s = 0;
    for (let i = 0; i < r.length; i++) s += wt[i] * (r[i] - m) ** 2;
    return s / wsum;
  };
  const add = (r, d, sign = 1) => r.map((v, i) => v + sign * d[i]);
  /* sharp treble filters chase one unit's resonance, so Q is capped lower there */
  const legal = f => ({
    ...f,
    freq: clamp(f.freq, f.type === 'LSQ' ? [freqMin, 500] : f.type === 'HSQ' ? [Math.min(4000, freqMax), freqMax] : [freqMin, freqMax]),
    gain: clamp(f.gain, [gainMin, gainMax]),
    q: clamp(f.q, f.type !== 'PK' ? [0.5, 0.9] : [0.4, Math.min(qMax, f.freq > 4000 ? 4 : 6)]),
  });

  /* two peaks almost on top of each other waste a filter slot and can't be
     told apart on the graph: keep them at least a quarter octave apart */
  const clear = (f, self) => f.type !== 'PK' || parts.every(p =>
    p === self || p.f.type !== 'PK' || Math.abs(Math.log2(p.f.freq / f.freq)) >= 0.25);

  let resid = start.slice();
  let err = cost(resid);
  const parts = []; // {f: filter, d: its response}

  /* stage 1: the filter that helps most, tried at the largest error first and
     then at the next ones when that spot is already taken */
  const place = () => {
    const m = mean(resid);
    const size = i => Math.abs(resid[i] - m) * wt[i];
    let spots = freqs.map((_, i) => i).sort((i, j) => size(j) - size(i));
    for (let tries = 0; tries < 6 && spots.length; tries++) {
      const at = spots[0], peak = resid[at] - m;
      if (Math.abs(peak) < 0.4) return false;
      let best = null;
      for (const mul of [0.65, 0.8, 0.9, 1, 1.12, 1.28, 1.5]) {
        for (const g of [1, 0.8, 0.6]) {
          for (const [type, q] of starts) {
            const freq = freqs[at] * mul;
            if ((type === 'LSQ' && freq > 500) || (type === 'HSQ' && freq < 4000)) continue;
            const f = legal({ type, freq, gain: -peak * g, q, on: true });
            if (!clear(f)) continue;
            const d = filterDb(f, trig);
            const e = cost(add(resid, d));
            if (!best || e < best.e) best = { f, d, e };
          }
        }
      }
      if (best && best.e < err - 0.002) {
        parts.push({ f: best.f, d: best.d });
        resid = add(resid, best.d);
        err = best.e;
        return true;
      }
      spots = spots.filter(i => Math.abs(Math.log2(freqs[i] / freqs[at])) > 0.25);
    }
    return false;
  };

  /* stage 2: joint refinement. The tiny gain penalty stops pairs of filters
     from growing huge while cancelling each other out. */
  const pen = f => 0.0004 * f.gain * f.gain;
  const refine = () => {
    let size = 1;
    for (let pass = 0; pass < 120 && size > 0.04; pass++) {
      let moved = false;
      for (const p of parts) {
        const rest = add(resid, p.d, -1);
        let cur = err + pen(p.f);
        for (const [k, v] of [['freq', 1], ['freq', -1], ['gain', 1], ['gain', -1], ['q', 1], ['q', -1]]) {
          const next = { ...p.f };
          if (k === 'gain') next.gain += v * 1.5 * size;
          else next[k] *= Math.pow(2, v * (k === 'freq' ? 0.25 : 0.5) * size);
          const f = legal(next);
          if (!clear(f, p)) continue;
          const d = filterDb(f, trig);
          const r = add(rest, d);
          const e = cost(r);
          if (e + pen(f) < cur - 1e-5) {
            p.f = f; p.d = d; resid = r; err = e; cur = e + pen(f); moved = true;
          }
        }
      }
      if (!moved) size /= 2;
    }
  };

  /* refining frees up room, so go back and fill any slots still open */
  for (let round = 0; round < 4 && parts.length < maxFilters; round++) {
    const had = parts.length;
    while (parts.length < maxFilters && place());
    if (parts.length === had) break;
    refine();
  }

  return parts.map(p => tidy(p.f))
    .filter(f => Math.abs(f.gain) >= 0.2)
    .sort((a, b) => a.freq - b.freq);
}

/* round to what players and dongles accept */
export function tidy(f) {
  return {
    type: f.type,
    freq: f.freq < 100 ? +round(f.freq, 0.1).toFixed(1) : Math.round(f.freq),
    gain: hasGain(f.type) ? +round(f.gain, 0.1).toFixed(1) || 0 : 0,
    q: +round(f.q, 0.01).toFixed(2),
    on: f.on !== false,
  };
}

/* ---------------- untrusted input ---------------- */
const ALIAS = {
  PK: 'PK', PEQ: 'PK', PEAK: 'PK', PEAKING: 'PK',
  LSQ: 'LSQ', LSC: 'LSQ', LS: 'LSQ', LOWSHELF: 'LSQ',
  HSQ: 'HSQ', HSC: 'HSQ', HS: 'HSQ', HIGHSHELF: 'HSQ',
  LP: 'LP', LPQ: 'LP', LOWPASS: 'LP', HP: 'HP', HPQ: 'HP', HIGHPASS: 'HP',
  NO: 'NO', NOTCH: 'NO',
};
/* share links, localStorage and imported files all pass through here */
export function sanitizeFilters(list) {
  const out = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (out.length >= MAX_FILTERS) break;
    if (!f || typeof f !== 'object') continue;
    const type = ALIAS[String(f.type ?? 'PK').toUpperCase()];
    const freq = Number(f.freq ?? f.fc ?? f.frequency), gain = Number(f.gain ?? 0);
    let q = Number(f.q ?? f.Q);
    if (!type || !(freq > 0) || !Number.isFinite(freq) || !Number.isFinite(gain)) continue;
    if (!(q > 0) || !Number.isFinite(q)) q = type === 'PK' || type === 'NO' ? 1.41 : 0.71;
    out.push(tidy({
      type, freq: clamp(freq, LIMITS.freq), gain: clamp(gain, LIMITS.gain), q: clamp(q, LIMITS.q),
      on: f.on !== false && f.enabled !== false && f.disabled !== true,
    }));
  }
  return out;
}

/* compact form for share URLs */
export const packFilters = fs => fs.map(f => [f.type, f.freq, f.gain, f.q, f.on ? 1 : 0]);
export const unpackFilters = rows => sanitizeFilters((Array.isArray(rows) ? rows : [])
  .filter(Array.isArray).map(([type, freq, gain, q, on]) => ({ type, freq, gain, q, on: on !== 0 })));

/* ---------------- export ---------------- */
function parametric(filters, names) {
  const lines = [`Preamp: ${preampFor(filters).toFixed(1)} dB`];
  filters.filter(f => f.on).forEach((f, i) => {
    const gain = hasGain(f.type) ? ` Gain ${f.gain.toFixed(1)} dB` : '';
    lines.push(`Filter ${i + 1}: ON ${names[f.type] || f.type} Fc ${f.freq} Hz${gain} Q ${f.q.toFixed(2)}`);
  });
  return lines.join('\n') + '\n';
}
function graphicEq(filters) {
  const freqs = Array.from({ length: 127 }, (_, i) => Math.round(20 * Math.pow(1000, i / 126)));
  const pre = preampFor(filters);
  return 'GraphicEQ: ' + eqResponse(filters, freqs)
    .map((v, i) => `${freqs[i]} ${(v + pre).toFixed(1)}`).join('; ') + '\n';
}
export const EXPORTS = [
  { id: 'apo', label: 'EQUALIZER APO · PEACE · POWERAMP', file: 'ParametricEQ.txt', build: fs => parametric(fs, { LSQ: 'LSC', HSQ: 'HSC', LP: 'LPQ', HP: 'HPQ' }) },
  { id: 'graphic', label: 'WAVELET · JAMESDSP', file: 'GraphicEQ.txt', build: graphicEq },
  { id: 'squig', label: 'SQUIG.LINK', file: 'squig-EQ.txt', build: fs => parametric(fs, { LP: 'LPQ', HP: 'HPQ' }) },
];

/* ---------------- import ---------------- */

/* Returns {filters, skipped}. Throws Error with a readable message. `skipped`
   counts lines that could not be used (per-ear blocks, unknown types). */
export function parseEq(input) {
  const text = String(input || '').replace(/^\uFEFF/, '');
  if (/^\s*[{[]/.test(text)) {
    let j;
    try { j = JSON.parse(text); } catch { throw new Error('NOT VALID JSON'); }
    const list = Array.isArray(j) ? j : j.filters || j.parametricEQ?.filters || j.eq?.filters;
    const filters = sanitizeFilters(list);
    if (!filters.length) throw new Error('NO FILTERS FOUND IN THIS JSON');
    return { filters, skipped: list.length - filters.length };
  }
  const g = text.match(/^\s*GraphicEQ\s*:\s*([^\r\n]*)/im);
  if (g) return { filters: fitGraphic(g[1]), skipped: 0 };

  const found = [];
  let lines = 0, all = true;
  for (const line of text.split(/\r?\n/)) {
    const ch = line.match(/^\s*Channel\s*:\s*(.+?)\s*$/i);
    if (ch) { all = /^(all|L\s+R)$/i.test(ch[1]); continue; }
    if (!/^\s*Filter\s*\d*\s*:/i.test(line)) continue;
    if (/\bNone\b/i.test(line)) continue; // REW writes its empty slots like this
    lines++;
    /* a curve here is the average of both ears, so one-ear filters can't apply */
    if (!all) continue;
    const m = line.match(/:\s*(ON|OFF)\s+([A-Z]+)/i);
    const fc = line.match(/Fc\s+([\d.,]+)\s*(k?)Hz/i);
    if (!m || !fc) continue;
    const gain = line.match(/Gain\s+([+-]?[\d.]+)\s*dB/i);
    const type = ALIAS[m[2].toUpperCase()];
    if (!type || (hasGain(type) && !gain)) continue;
    const bw = line.match(/\bBW\s+Oct\s+([\d.]+)/i);
    const q = line.match(/\bQ\s+([\d.]+)/i);
    const oct = bw ? parseFloat(bw[1]) : 0;
    /* "1,234" is a thousands separator in REW exports */
    found.push({
      type, on: /on/i.test(m[1]),
      freq: parseFloat(fc[1].replace(/,/g, '')) * (fc[2] ? 1000 : 1),
      gain: gain ? parseFloat(gain[1]) : 0,
      q: q ? parseFloat(q[1]) : oct > 0 ? Math.sqrt(2 ** oct) / (2 ** oct - 1) : undefined,
    });
  }
  const filters = sanitizeFilters(found);
  if (!filters.length) throw new Error(lines ? 'NO USABLE FILTERS — PER-EAR EQ IS NOT SUPPORTED' : 'NOT AN EQ FILE — EXPECTED "FILTER 1: ON PK FC …" OR "GRAPHICEQ: …"');
  return { filters, skipped: lines - filters.length };
}

/* a GraphicEQ line is a curve, not filters: fit parametric filters to it */
function fitGraphic(body) {
  const pts = body.split(';').map(p => p.trim().split(/\s+/).map(Number))
    .filter(([f, v]) => f > 0 && Number.isFinite(f) && Number.isFinite(v)).sort((a, b) => a[0] - b[0]);
  if (pts.length < 5) throw new Error('GRAPHICEQ LINE HAS TOO FEW BANDS');
  const at = f => {
    if (f <= pts[0][0]) return pts[0][1];
    const i = pts.findIndex(p => p[0] >= f);
    if (i < 0) return pts[pts.length - 1][1];
    const [f0, v0] = pts[i - 1], [f1, v1] = pts[i];
    return f1 === f0 ? v1 : v0 + Math.log(f / f0) / Math.log(f1 / f0) * (v1 - v0);
  };
  const filters = autoEq(PEAK_GRID.map(() => 0), PEAK_GRID.map(at), PEAK_GRID, { maxFilters: 10, freqMax: 20000, gainMax: 20 });
  if (!filters.length) throw new Error('THIS GRAPHICEQ IS FLAT — NOTHING TO IMPORT');
  return filters;
}
