/* Dongle tests: fitting an EQ to a dongle, and writing and reading it through
   the devicePEQ handlers. The captures in test/dongles/ are recordings of real
   dongles from the devicePEQ project. Run: node test/dongle.test.mjs */
import { readFileSync } from 'node:fs';
import { eqResponse } from '../public/eq-core.js';
import {
  active, apart, capsOf, cleanRead, fits, fitTo, fromDevice, preampToSend, qOfSlope, sameSound, slopeOfQ, toDevice, writableSlots,
} from '../public/dongle-core.js';
import { FakeFiio, FakeWalkPlay } from './dongles/fakes.mjs';

const log = console.log;
console.log = () => {}; // the handlers log every packet
/* the browser fetches the limits file; Node can't fetch file: addresses */
globalThis.fetch = async url => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
let plugged = null;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hid: { requestDevice: async () => [plugged], getDevices: async () => [plugged] } } });
const hid = await (await import('../public/devicepeq/usbHidConnector.js')).UsbHIDConnector;
const connect = async d => { plugged = d; const device = await hid.getDeviceConnected(); return { device, caps: capsOf(device) }; };

let pass = 0, total = 0;
const ok = (name, cond, extra = '') => { total++; if (cond) pass++; else log('FAIL', name, extra); };
const near = (a, b, e) => Math.abs(a - b) <= e;

const EQ = [
  { type: 'LSQ', freq: 105, gain: 6.2, q: 0.7, on: true },
  { type: 'PK', freq: 800, gain: -2.5, q: 1.4, on: true },
  { type: 'PK', freq: 3100, gain: 4, q: 2, on: false },
  { type: 'HSQ', freq: 9000, gain: -4.5, q: 0.7, on: true },
];

/* pure helpers */
for (const g of [-10, -3, 0.5, 8]) for (const q of [0.5, 0.7071, 1.2]) ok(`slope round trip ${g} ${q}`, near(qOfSlope(slopeOfQ(q, g), g), q, 1e-9));
ok('Q 0.7071 is slope 1', near(slopeOfQ(Math.SQRT1_2, 6), 1, 1e-9));
ok('maker presets are not offered', writableSlots([{ id: 0, name: 'Jazz' }, { id: 4, name: 'USER1' }]).length === 1);
ok('half an answer is no EQ', cleanRead({ filters: [{ freq: 100, gain: 1, q: 1 }, undefined] }) === null && cleanRead({ filters: [] }) === null);

/* WalkPlay */
{
  const fake = new FakeWalkPlay(), { device, caps } = await connect(fake);
  ok('walkplay limits', caps.max === 10 && caps.lo === -10 && caps.preamp && caps.readable && caps.types.length === 3, JSON.stringify(caps));
  const before = cleanRead(await hid.pullFromDevice(device, 101));
  ok('walkplay read', before && fromDevice(before.filters, caps).length === 1 && before.filters[2].gain === 2);
  const list = toDevice(EQ, caps);
  await hid.pushToDevice(device, null, 101, preampToSend(-5.3, caps), list);
  ok('walkplay saved, pre-amp rounded down', fake.saved === 1 && fake.gain === 250, `${fake.saved} ${fake.gain}`);
  const after = cleanRead(await hid.pullFromDevice(device, 101));
  ok('walkplay reads back the same EQ', sameSound(list, after.filters, caps) && apart(active(EQ), fromDevice(after.filters, caps), { level: false }) < 0.1);
  ok('walkplay different EQ is noticed', !sameSound(list, before.filters, caps));
  /* the coefficients themselves, at the dongle's 96 kHz */
  const word = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) / 2 ** 30;
  const db = f => fake.bands.reduce((sum, b) => {
    const [b0, b1, b2, a1, a2] = [0, 4, 8, 12, 16].map(i => word(b, i)), w = 2 * Math.PI * f / 96000;
    const mag = (x, y, z) => Math.hypot(x + y * Math.cos(w) + z * Math.cos(2 * w), y * Math.sin(w) + z * Math.sin(2 * w));
    return sum + 20 * Math.log10(mag(b0, b1, b2) / mag(1, -a1, -a2));
  }, 0);
  const freqs = [30, 60, 105, 200, 500, 800, 1500, 3000, 6000], want = eqResponse(active(EQ), freqs);
  const worst = Math.max(...freqs.map((f, i) => Math.abs(db(f) - want[i])));
  ok('walkplay filters sound like the graph', worst < 0.15, worst);
  await hid.pushToDevice(device, null, 101, before.gain, before.filters);
  ok('walkplay restore', sameSound(before.filters, cleanRead(await hid.pullFromDevice(device, 101)).filters, caps) && fake.gain === 0);
}

/* FiiO, with presets */
{
  const fake = new FakeFiio(), { device, caps } = await connect(fake);
  const slots = writableSlots(await hid.getAvailableSlots(device));
  ok('fiio offers only user presets', slots.map(s => s.name).join() === 'USER1,USER2,USER3');
  ok('fiio current preset', await hid.getCurrentSlot(device) === 4);
  await hid.enablePEQ(device, true, 8);
  const list = toDevice(EQ, caps);
  await hid.pushToDevice(device, null, 8, preampToSend(-6.2, caps), list);
  const after = cleanRead(await hid.pullFromDevice(device, 8));
  ok('fiio writes the chosen preset only', fake.slot === 8 && fake.presets[4].bands[0][2] === 0 && sameSound(list, after.filters, caps));
  ok('fiio pre-amp', near(after.gain, -6.2, 0.05), after.gain);
}

/* fitting */
{
  const caps = { max: 5, lo: -12, hi: 6, qMin: 0.1, qMax: 5, types: ['PK'] };
  const big = [...EQ, ...[200, 400, 1500, 2500, 6000].map((freq, i) => ({ type: 'PK', freq, gain: i % 2 ? 2 : -2, q: 1.5, on: true }))];
  ok('too much for this dongle', !fits(big, caps) && fits(EQ, { ...caps, hi: 12, types: ['PK', 'LSQ', 'HSQ'] }));
  const r = fitTo(big, caps);
  ok('fitted EQ is legal', r.filters.length > 0 && fits(r.filters, caps), JSON.stringify(r));
  ok('fitted EQ is close', r.off < 2, r.off);
  const cut = fitTo([{ type: 'HP', freq: 40, gain: 0, q: 0.7, on: true }], caps);
  ok('high-pass becomes legal filters', fits(cut.filters, caps) && cut.filters.length > 0);
}

/* recordings of real dongles */
for (const [file, max] of [['walkplay_schemeno16_protocol_max', 10], ['ktmicro_tanchjim_bunny_dsp', 5], ['fiio_fiio_ka17', 10], ['walkplay_schemeno11_epz_tp13', 8]]) {
  const cap = JSON.parse(readFileSync(new URL(`dongles/${file}.json`, import.meta.url), 'utf8'));
  const fake = new FakeWalkPlay(cap.device);
  fake.answer = b => {
    /* FiiO recordings are a list of answers: find the one to this command */
    if (cap.sequence) return cap.sequence.map(r => r.data).find(r => b[0] === 0xbb && r[4] === b[4] && (b[4] !== 0x15 || r[6] === b[6]));
    const hit = cap.exchanges.find(e => e.send.data?.length === b.length && e.send.data.every((v, i) => v === null || v === b[i]));
    return hit?.responses[0]?.data;
  };
  const { device, caps } = await connect(fake);
  const raw = cleanRead(await hid.pullFromDevice(device, device.modelConfig.availableSlots[0].id).catch(() => null));
  ok(`${file}: ${max} filters`, raw?.filters.length === max && caps.max === max, `${raw?.filters.length} ${caps.max}`);
  ok(`${file}: plausible values`, raw && fromDevice(raw.filters, caps).every(f => f.freq >= 20 && f.freq <= 20000 && Math.abs(f.gain) <= 24 && f.q > 0));
}

log(`${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
