/* listen.js — hear the EQ of the curve being edited: pink noise or your own
   file, a level-matched A/B switch, and a blind test.

   Filters run as IIRFilterNodes with the same coefficients the graph uses, so
   what is heard is what is drawn. (An AudioWorklet would need HTTPS, and this
   app is often opened over plain http on a home network.) */
import { biquad, eqResponse, preampFor } from './eq-core.js';
import { guessOdds } from './score-core.js';
import { currentEq } from './eq-panel.js';
import { t } from './i18n.js';

const $ = s => document.querySelector(s);
const FADE = 0.015;
const LEVEL_GRID = Array.from({ length: 90 }, (_, i) => 100 * Math.pow(80, i / 89)); // 100 Hz – 8 kHz
const toGain = db => Math.pow(10, db / 20);

let toast = () => {};
let ac = null, master = null;
let src = null, bus = null;  // playing source and its input bus
let wet = null, dry = null;  // {nodes, gain} for EQ, GainNode for the original
let track = null;            // {name, buffer}
let side = 'eq';             // what is heard: 'eq' | 'raw'
let heard = null;            // filters currently wired in
let test = null;             // {n, picks, eqIsFirst, filters}
let starting = false;

const usable = () => { const e = currentEq(); return e ? e.filters.filter(f => f.on) : []; };

/* gain for each side: the EQ gets its pre-amp, the original is brought to the
   same loudness, because the louder one always seems better */
export function abGains(filters) {
  const pre = preampFor(filters);
  const power = eqResponse(filters, LEVEL_GRID).reduce((s, db) => s + Math.pow(10, db / 10), 0) / LEVEL_GRID.length;
  return { eq: toGain(pre), raw: toGain(pre + 10 * Math.log10(power)) };
}

function pinkNoise(seconds = 12) {
  const rate = ac.sampleRate, buf = ac.createBuffer(1, rate * seconds, rate), d = buf.getChannelData(0);
  const b = [0, 0, 0, 0, 0, 0, 0]; // Paul Kellet's filter
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b[0] = 0.99886 * b[0] + w * 0.0555179; b[1] = 0.99332 * b[1] + w * 0.0750759;
    b[2] = 0.969 * b[2] + w * 0.153852; b[3] = 0.8665 * b[3] + w * 0.3104856;
    b[4] = 0.55 * b[4] + w * 0.5329522; b[5] = -0.7616 * b[5] - w * 0.016898;
    d[i] = b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362;
    b[6] = w * 0.115926;
    sum += d[i] * d[i];
  }
  const k = 0.1 / Math.sqrt(sum / d.length); // −20 dBFS RMS leaves room for peaks
  for (let i = 0; i < d.length; i++) d[i] *= k;
  return buf;
}

const fade = (param, to) => { const now = ac.currentTime; param.cancelScheduledValues(now); param.setTargetAtTime(to, now, FADE); };

/* build the filter chain for `filters` and cross-fade from the old one */
function wire(filters) {
  const old = wet, g = abGains(filters);
  const gain = ac.createGain();
  gain.gain.value = 0;
  let node = bus;
  const nodes = filters.map(f => {
    const [b0, b1, b2, a1, a2] = biquad(f, ac.sampleRate);
    const n = ac.createIIRFilter([b0, b1, b2], [1, a1, a2]);
    node.connect(n); node = n;
    return n;
  });
  node.connect(gain).connect(master);
  wet = { nodes, gain, first: nodes[0] || gain };
  heard = filters;
  if (old) {
    fade(old.gain.gain, 0);
    const from = bus;
    setTimeout(() => { try { from.disconnect(old.first); } catch {} old.nodes.forEach(n => n.disconnect()); old.gain.disconnect(); }, FADE * 8000);
  }
  setSide(side, g);
}
function setSide(to, g = abGains(heard || [])) {
  side = to;
  if (!wet) return;
  fade(wet.gain.gain, to === 'eq' ? g.eq : 0);
  fade(dry.gain, to === 'eq' ? 0 : g.raw);
}

async function play() {
  if (starting) return;
  starting = true; // a second click while audio starts must not start a second sound
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    await ac.resume();
    if (!master) { master = ac.createGain(); master.connect(ac.destination); }
    master.gain.value = volume();
    stop();
    bus = ac.createGain();
    dry = ac.createGain();
    dry.gain.value = 0;
    bus.connect(dry).connect(master);
    src = ac.createBufferSource();
    src.buffer = $('#ls-src').value === 'file' && track ? track.buffer : pinkNoise();
    src.loop = true;
    src.connect(bus);
    wire(test ? test.filters : usable());
    src.start();
  } catch { stop(); toast(t('THIS BROWSER COULD NOT START AUDIO'), true); }
  finally { starting = false; render(); }
}
function stop() {
  if (src) { try { src.stop(); } catch {} src.disconnect(); }
  bus?.disconnect(); dry?.disconnect(); wet?.gain.disconnect();
  src = bus = dry = wet = heard = null;
}
/* slider position squared: closer to how loudness is perceived */
const volume = () => (Number($('#ls-vol').value) / 100) ** 2;

async function openFile(file) {
  if (file.size > 80 * 1024 * 1024) { toast(t('FILE TOO LARGE — 80 MB AT MOST'), true); return; }
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    track = { name: file.name, buffer: await ac.decodeAudioData(await file.arrayBuffer()) };
  } catch { toast(t('THIS BROWSER CANNOT READ THAT AUDIO FILE'), true); return; }
  $('#ls-src option[value=file]').textContent = file.name;
  $('#ls-src option[value=file]').disabled = false;
  $('#ls-src').value = 'file';
  if (src) play(); else render();
}

/* ---------------- blind test ---------------- */
const coin = () => crypto.getRandomValues(new Uint8Array(1))[0] < 128;
const show = option => { test.option = option; setSide((option === 1) === test.eqIsFirst ? 'eq' : 'raw'); render(); };

function startTest() {
  const filters = usable();
  if (!filters.length) return;
  $('#ls-result').textContent = '';
  test = { n: Number($('#ls-n').value), picks: [], eqIsFirst: coin(), option: 1, filters };
  if (src) { if (heard !== filters) wire(filters); show(1); }
  else { side = test.eqIsFirst ? 'eq' : 'raw'; play(); }
  render();
}
function pick(option) {
  test.picks.push((option === 1) === test.eqIsFirst);
  if (test.picks.length < test.n) { test.eqIsFirst = coin(); show(1); return; }
  const k = test.picks.filter(Boolean).length, n = test.n, p = guessOdds(k, n);
  const verdict = p >= 0.05 ? t('GUESSING COULD GIVE THE SAME RESULT (P = {p}), SO THIS SHOWS NO CLEAR PREFERENCE.', { p: p.toFixed(2) })
    : k > n / 2 ? t('THAT IS UNLIKELY TO BE LUCK (P = {p}): YOU PREFER THE EQ.', { p: p.toFixed(3) })
    : t('THAT IS UNLIKELY TO BE LUCK (P = {p}): YOU PREFER THE ORIGINAL.', { p: p.toFixed(3) });
  endTest(`${t('YOU PICKED THE EQ {k} OF {n} TIMES.', { k, n })} ${verdict}`);
}
function endTest(message = '') {
  test = null;
  $('#ls-result').textContent = message;
  setSide('eq');
  render();
}

/* ---------------- panel ---------------- */
function render() {
  const has = usable().length > 0, on = !!src;
  $('#ls-play').textContent = on ? t('STOP') : t('PLAY');
  $('#ls-play').setAttribute('aria-pressed', String(on));
  $('#ls-ab').hidden = !!test;
  for (const b of document.querySelectorAll('#ls-ab button')) {
    b.classList.toggle('on', b.dataset.side === side);
    b.setAttribute('aria-pressed', String(b.dataset.side === side));
    b.disabled = !has;
  }
  $('#ls-start').disabled = !has;
  $('#ls-setup').hidden = !!test;
  $('#ls-test').hidden = !test;
  if (!test) return;
  $('#ls-trial').textContent = t('ROUND {i} OF {n}', { i: test.picks.length + 1, n: test.n });
  for (const b of document.querySelectorAll('#ls-opts button')) {
    const cur = Number(b.dataset.opt) === test.option;
    b.classList.toggle('on', cur);
    b.setAttribute('aria-pressed', String(cur));
  }
}

let timer = 0;
/* called after every chart render: follow edits while playing */
export function syncListen() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = usable();
    const key = JSON.stringify(now);
    if (test && key !== JSON.stringify(test.filters)) endTest(t('TEST STOPPED BECAUSE THE EQ CHANGED.'));
    if (!currentEq() && src) stop();
    if (src && key !== JSON.stringify(heard)) wire(now);
    render();
  }, 80);
}

export function initListen(context) {
  toast = context.toast;
  const on = (sel, ev, fn) => $(sel).addEventListener(ev, fn);
  on('#ls-play', 'click', () => { if (src) { stop(); render(); } else play(); });
  on('#ls-vol', 'input', () => { if (master) fade(master.gain, volume()); });
  on('#ls-src', 'change', () => { if (src) play(); });
  on('#ls-file', 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); });
  for (const b of document.querySelectorAll('#ls-ab button')) b.addEventListener('click', () => { setSide(b.dataset.side); render(); });
  on('#ls-start', 'click', startTest);
  on('#ls-quit', 'click', () => endTest());
  for (const b of document.querySelectorAll('#ls-opts button')) b.addEventListener('click', () => show(Number(b.dataset.opt)));
  for (const b of document.querySelectorAll('#ls-picks button')) b.addEventListener('click', () => pick(Number(b.dataset.opt)));
  render();
}
