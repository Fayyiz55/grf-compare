/* dongle.js — reads and writes the EQ stored in a USB dongle, over WebHID
   (Chrome, Edge and Opera on a computer). The protocols are devicePEQ's, in
   ./devicepeq/, loaded only when somebody connects a dongle. */
import { currentEq, replaceEq } from './eq-panel.js';
import { preampFor } from './eq-core.js';
import {
  active, capsOf, cleanRead, fits, fitTo, fromDevice, preampToSend, sameSound, toDevice, writableSlots,
} from './dongle-core.js';
import { t } from './i18n.js';

const $ = s => document.querySelector(s);
const STORE = 'sq-dongle';
const wait = ms => new Promise(r => setTimeout(r, ms));

let ctx = null;
let lib = null;      // Promise of {hid, list}
let dev = null;      // {device, caps, slots, all, slot, playing, sure, raw}
let busy = false;
let armed = false;   // a risky write was tapped once
let note = null;     // () => text, so a language switch can write it again
let bad = false;

const load = () => (lib ||= Promise.all([import('./devicepeq/usbHidConnector.js'), import('./devicepeq/usbDeviceConfig.js')])
  .then(async ([c, d]) => ({ hid: await c.UsbHIDConnector, list: d.usbHidDeviceHandlerConfig }))
  .catch(e => { lib = null; throw e; }));

const say = (fn, isBad = false) => { note = fn; bad = isBad; };

/* ---------------- what was on the dongle before ---------------- */
const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const keyOf = d => { const r = d.device.rawDevice; return [r.vendorId, r.productId, r.productName, d.slot].join(':'); };
function putStore(key, rec) {
  const all = readStore();
  if (rec) all[key] = rec; else delete all[key];
  try { localStorage.setItem(STORE, JSON.stringify(all)); } catch {}
}
/* keep the owner's EQ, not one of our own earlier writes */
function backUp(d) {
  if (!d.raw) return;
  const rec = readStore()[keyOf(d)];
  if (rec?.wrote && sameSound(rec.wrote, d.raw.filters, d.caps)) return;
  putStore(keyOf(d), { old: d.raw });
}

/* ---------------- device steps ---------------- */
async function read(d) {
  d.raw = null;
  if (!d.caps.readable) return;
  const { hid } = await load();
  /* handlers reject with plain values, partial answers included */
  d.raw = cleanRead(await hid.pullFromDevice(d.device, d.slot).catch(() => null));
}

/* dongles with several presets only show the one that is playing */
async function goToSlot(d) {
  if (d.all.length < 2 || d.playing === d.slot) return;
  const { hid } = await load();
  await hid.enablePEQ(d.device, true, d.slot);
  await wait(300);
  d.playing = d.slot;
  await read(d);
}

async function connect() {
  const { hid, list } = await load();
  const device = await hid.getDeviceConnected();
  if (device?.cancelled) return;
  if (!device || device.unsupported) {
    say(() => t('COULD NOT OPEN THE DONGLE. CLOSE OTHER APPS THAT USE IT, THEN TRY AGAIN.'), true);
    return;
  }
  const caps = capsOf(device);
  const all = (await hid.getAvailableSlots(device)) || [];
  const slots = writableSlots(all);
  const playing = caps.readable ? await hid.getCurrentSlot(device).catch(() => null) : null;
  const vendor = list.find(v => v.vendorIds.includes(device.rawDevice.vendorId));
  dev = {
    device, caps, all, slots, playing,
    slot: slots.some(s => s.id === playing) ? playing : slots[0]?.id,
    sure: !device.modelConfig.experimental && !!(device.deviceGroup || vendor?.devices?.[device.model]),
  };
  note = null;
  await read(dev);
  if (!dev) return; // unplugged meanwhile
  if (caps.readable && !dev.raw) say(() => t('CONNECTED, BUT THE EQ ON IT COULD NOT BE READ. WRITING IS A GUESS.'), true);
  else if (!dev.sure) say(() => t('THIS MODEL IS NOT IN THE KNOWN LIST. WRITING IS A GUESS.'), true);
}

async function disconnect() {
  const { hid } = await load();
  await hid.disconnectDevice();
  dev = null; note = null;
}

async function send(filters, gain) {
  const d = dev, { hid } = await load();
  const restarts = await hid.pushToDevice(d.device, null, d.slot, gain, filters.map(f => ({ ...f })));
  d.playing = d.slot;
  if (restarts === true) {
    await hid.disconnectDevice();
    dev = null;
    say(() => t('SAVED. THE DONGLE IS RESTARTING. CONNECT IT AGAIN TO CHECK.'));
    return;
  }
  if (!d.caps.readable) { say(() => t('SENT. THIS DONGLE CANNOT BE READ BACK, SO CHECK IT BY EAR.')); return; }
  await wait(500);
  await read(d);
  if (d.raw && sameSound(filters, d.raw.filters, d.caps)) say(() => t('SAVED ON THE DONGLE AND CHECKED.'));
  else if (d.raw) say(() => t('THE DONGLE REPORTS A DIFFERENT EQ THAN WAS SENT. TRY AGAIN, OR RESTORE THE OLD ONE.'), true);
  else say(() => t('SENT, BUT IT COULD NOT BE READ BACK. CHECK IT BY EAR.'), true);
}

async function write() {
  const mine = active(currentEq()?.filters || []);
  if (!mine.length || !fits(mine, dev.caps)) return;
  const wasArmed = armed;
  armed = false;
  await goToSlot(dev);
  if (!dev) return;
  if (!wasArmed && (!dev.sure || (dev.caps.readable && !dev.raw))) { armed = true; return; }
  backUp(dev);
  const list = toDevice(mine, dev.caps), key = keyOf(dev), { caps } = dev;
  await send(list, preampToSend(preampFor(mine), caps));
  const rec = readStore()[key];
  if (rec) putStore(key, { ...rec, wrote: list });
}

async function restore() {
  const key = keyOf(dev), rec = readStore()[key];
  if (!rec) return;
  await goToSlot(dev);
  if (!dev) return;
  await send(rec.old.filters, rec.old.gain);
  if (!bad) putStore(key, null);
}

/* ---------------- panel ---------------- */
async function run(fn) {
  if (busy) return;
  busy = true;
  if (fn !== write) armed = false;
  render();
  try { await fn(); }
  catch (e) {
    console.warn('dongle:', e);
    say(() => t('THE DONGLE STOPPED ANSWERING. UNPLUG IT, PLUG IT IN AND CONNECT AGAIN.'), true);
  }
  busy = false;
  render();
}

function render() {
  const can = !!navigator.hid;
  $('#dg-connect').hidden = !can;
  $('#dg-connect').disabled = busy;
  $('#dg-connect').textContent = dev ? t('DISCONNECT') : t('CONNECT DONGLE');
  $('#dg-body').hidden = !dev;
  const info = $('#dg-info'), out = $('#dg-note');
  if (!can) {
    info.textContent = window.isSecureContext
      ? t('TO WRITE EQ TO A USB DONGLE, OPEN THIS PAGE IN CHROME OR EDGE ON A COMPUTER.')
      : t('TO WRITE EQ TO A USB DONGLE, OPEN THIS PAGE OVER HTTPS.');
    out.textContent = '';
    return;
  }
  const slot = $('#dg-slot');
  slot.hidden = !dev || dev.slots.length < 2;
  if (!dev) {
    info.textContent = t('SAVES THIS EQ INSIDE A USB DONGLE OR DSP CABLE, SO IT WORKS IN EVERY APP.');
    out.textContent = busy ? t('WORKING…') : note ? note() : '';
    out.classList.toggle('bad', bad && !busy);
    return;
  }
  const { caps, device, raw } = dev;
  info.textContent = `${device.model || device.manufacturer} · ${t('{n} FILTERS, {lo} TO +{hi} dB', { n: caps.max, lo: caps.lo, hi: caps.hi })}`;
  slot.disabled = busy;
  slot.replaceChildren(...dev.slots.map(s => ctx.el('option', { value: String(s.id), text: s.name })));
  slot.value = String(dev.slot);

  const mine = active(currentEq()?.filters || []);
  const ok = fits(mine, caps), usable = mine.length > 0;
  $('#dg-write').disabled = busy || !usable || !ok;
  $('#dg-write').textContent = armed ? t('TAP AGAIN TO WRITE') : t('WRITE EQ TO DONGLE');
  $('#dg-fit').hidden = ok;
  $('#dg-fit').disabled = busy;
  $('#dg-read').disabled = busy || !raw;
  $('#dg-restore').hidden = !readStore()[keyOf(dev)];
  $('#dg-restore').disabled = busy;

  const lines = [];
  if (busy) lines.push(t('WORKING…'));
  else {
    if (note) lines.push(note());
    if (!usable) lines.push(t('MAKE AN EQ ABOVE FIRST, OR LOAD THE ONE ON THE DONGLE.'));
    else if (!ok) lines.push(t('THIS EQ NEEDS MORE THAN THE DONGLE CAN STORE. FIT IT FIRST.'));
    else if (!note && raw && sameSound(toDevice(mine, caps), raw.filters, caps)) lines.push(t('THE DONGLE ALREADY HAS THIS EQ.'));
    if (usable && !caps.preamp) lines.push(t('THIS DONGLE TAKES NO PREAMP FROM HERE. IF LOUD PARTS DISTORT, LOWER THE GAINS.'));
  }
  out.textContent = lines.join(' ');
  out.classList.toggle('bad', bad && !busy && !!note);
}

let seen = null;
/* called by app.js after every chart render */
export function syncDongle() {
  if (!ctx) return;
  const now = JSON.stringify(currentEq());
  if (now !== seen) { // an edited EQ makes "saved" out of date
    if (seen !== null && !busy && !bad) note = null;
    armed = false;
    seen = now;
  }
  render();
}

export function initDongle(context) {
  ctx = context;
  const on = (sel, ev, fn) => $(sel).addEventListener(ev, fn);
  on('#dg-connect', 'pointerenter', () => { if (navigator.hid) load().catch(() => {}); });
  on('#dg-connect', 'click', () => run(dev ? disconnect : connect));
  on('#dg-slot', 'change', e => { dev.slot = dev.slots.find(s => String(s.id) === e.target.value).id; note = null; run(() => goToSlot(dev)); });
  on('#dg-write', 'click', () => run(write));
  on('#dg-restore', 'click', () => run(restore));
  on('#dg-read', 'click', () => {
    const list = fromDevice(dev.raw.filters, dev.caps);
    if (!list.length) { ctx.toast(t('THE EQ ON THE DONGLE IS FLAT')); return; }
    replaceEq(list);
    ctx.toast(t('{n} FILTERS LOADED FROM THE DONGLE', { n: list.length }));
  });
  on('#dg-fit', 'click', () => {
    const { filters, off } = fitTo(currentEq().filters, dev.caps);
    replaceEq(filters);
    ctx.toast(t('FITTED TO {n} FILTERS, WITHIN {db} dB. UNDO BRINGS THE OLD EQ BACK.', { n: filters.length, db: off.toFixed(1) }), off > 2);
  });
  navigator.hid?.addEventListener('disconnect', e => {
    if (!dev || e.device !== dev.device.rawDevice) return;
    dev = null; armed = false;
    if (!busy) { say(() => t('THE DONGLE WAS UNPLUGGED.')); render(); }
  });
  render();
}
