/* dongle-core.js — fits an EQ to what a USB dongle can store, and translates
   between this app's filters and the ones the devicePEQ handlers expect.
   No device access here; that is in dongle.js. */
import { autoEq, eqResponse, tidy } from './eq-core.js';

/* 24 points per octave, 20 Hz to 20 kHz */
const GRID = Array.from({ length: 240 }, (_, i) => 20 * Math.pow(1000, i / 239));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* handlers whose dongles take filter coefficients from us. They read a shelf's
   "q" as the slope S; everywhere else in this app it is a real Q. */
const SLOPE = new Set(['walkplayUsbHID', 'moondropUsbHidHandler', 'conexantUsbHidHandler']);
/* these write a pre-amp only when the config says the host must */
const PREAMP = new Set(['walkplayUsbHID', 'moondropUsbHidHandler', 'ktmicroUsbHidHandler']);

export function capsOf(device) {
  const c = device.modelConfig, h = device.handlerName;
  const shelfSlope = SLOPE.has(h) || c.shelfCompensation?.model === 'peakingAlpha';
  return {
    max: c.maxFilters, lo: c.minGain, hi: c.maxGain, qMin: c.minQ ?? 0.1, qMax: c.maxQ ?? 10,
    types: ['PK', ...(c.supportsLSFilter ? ['LSQ'] : []), ...(c.supportsHSFilter ? ['HSQ'] : [])],
    preamp: h === 'fiioUsbHID' || (PREAMP.has(h) && c.deviceHandlesPregain === false),
    wholePreamp: h === 'walkplayUsbHID' || h === 'ktmicroUsbHidHandler',
    readable: c.writeOnly !== true && c.supportsRead !== false,
    shelfSlope,
  };
}

/* filters that change the sound; the rest need no slot on the dongle */
export const active = filters => filters.filter(f => f.on !== false && (f.gain !== 0 || !['PK', 'LSQ', 'HSQ'].includes(f.type)));

export const fits = (filters, caps) => {
  const fs = active(filters);
  return fs.length <= caps.max && fs.every(f => caps.types.includes(f.type)
    && f.gain >= caps.lo && f.gain <= caps.hi && f.q >= caps.qMin && f.q <= caps.qMax);
};

/* the closest EQ this dongle can store, and how far off it is at worst (dB) */
export function fitTo(filters, caps) {
  const want = eqResponse(active(filters), GRID).map(v => clamp(v, caps.lo, caps.hi));
  const fitted = autoEq(GRID.map(() => 0), want, GRID, {
    maxFilters: caps.max, freqMin: 20, freqMax: 20000,
    types: caps.types, gainMin: caps.lo, gainMax: caps.hi, qMax: caps.qMax,
  });
  return { filters: fitted, off: apart(active(filters), fitted) };
}

/* largest difference in dB between two EQs, ignoring overall level when asked */
export function apart(a, b, { level = true } = {}) {
  const x = eqResponse(a, GRID), y = eqResponse(b, GRID);
  const d = x.map((v, i) => v - y[i]).filter((_, i) => GRID[i] >= 25 && GRID[i] <= 16000);
  const mid = level ? (Math.max(...d) + Math.min(...d)) / 2 : 0;
  return Math.max(...d.map(v => Math.abs(v - mid)));
}

/* RBJ shelves: 1/Q² = (A + 1/A)(1/S - 1) + 2 */
const sum = gain => { const A = Math.pow(10, gain / 40); return A + 1 / A; };
export const slopeOfQ = (q, gain) => 1 / (1 + (1 / (q * q) - 2) / sum(gain));
export const qOfSlope = (s, gain) => {
  const r = sum(gain) * (1 / s - 1) + 2;
  return r > 0 ? 1 / Math.sqrt(r) : 10;
};
const isShelf = f => f.type === 'LSQ' || f.type === 'HSQ';

/* always fills every slot, because some dongles keep filters that aren't
   overwritten. The idle ones get different frequencies: devicePEQ counts a
   dongle's slots by looking for the first one that repeats. */
export function toDevice(filters, caps) {
  const out = active(filters).slice(0, caps.max).map(f => ({
    type: f.type, freq: Math.round(f.freq), gain: Math.round(f.gain * 10) / 10,
    q: caps.shelfSlope && isShelf(f) ? slopeOfQ(f.q, f.gain) : f.q, disabled: false,
  }));
  while (out.length < caps.max) out.push({ type: 'PK', freq: 100 + 50 * out.length, gain: 0, q: 1, disabled: false });
  return out;
}

/* null when the answer is incomplete, so it is never shown or saved as an EQ */
export function cleanRead(result) {
  const list = Array.from(result?.filters || []);
  if (!list.length || list.some(f => !f || ![f.freq, f.gain, f.q].every(Number.isFinite))) return null;
  return {
    filters: list.map(({ type, freq, gain, q, disabled }) => ({ type: type || 'PK', freq, gain, q, disabled: !!disabled })),
    gain: Number.isFinite(result.globalGain) ? result.globalGain : 0,
  };
}

export function fromDevice(filters, caps) {
  return filters
    .filter(f => !f.disabled && f.freq >= 10 && f.q > 0 && (f.gain !== 0 || f.type === 'LP' || f.type === 'HP'))
    .map(f => tidy({
      type: f.type, freq: clamp(f.freq, 20, 20000), gain: f.gain,
      q: clamp(caps.shelfSlope && isShelf(f) ? qOfSlope(f.q, f.gain) : f.q, 0.1, 20), on: true,
    }));
}

/* dongles round what they store, so compare the sound and not the numbers */
export const sameSound = (rawA, rawB, caps) =>
  apart(fromDevice(rawA, caps), fromDevice(rawB, caps), { level: false }) < 0.5;

/* pre-amp to send. Dongles with whole-dB steps round down, never towards clipping.
   Moondrop's handler skips a plain 0, which would leave an old value in place. */
export const preampToSend = (db, caps) => {
  if (!caps.preamp) return 0;
  const v = caps.wholePreamp ? Math.floor(db) : db;
  return v === 0 && !caps.wholePreamp ? -0.001 : v;
};

/* presets the user may overwrite: never the maker's own */
export function writableSlots(slots) {
  const own = (slots || []).filter(s => /^(user|custom|profile)/i.test(s.name));
  return own.length ? own : (slots || []);
}
