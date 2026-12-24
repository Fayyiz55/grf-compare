/* eq-panel.js — the EQUALIZER panel, the draggable points on the graph, and
   the per-curve EQ store. app.js owns the curves and hands in what is needed
   through initEq(); the maths lives in eq-core.js. */
import {
  autoEq, eqResponse, matchRms, preampFor, parseEq, packFilters, unpackFilters, tidy,
  hasGain, EXPORTS, FILTER_TYPES, LIMITS, MAX_FILTERS,
} from './eq-core.js';
import { valueOnGrid, smoothCurve } from './fr-core.js';
import { t } from './i18n.js';

const $ = s => document.querySelector(s);
const STORE = 'sq-eq';
const STORE_MAX = 60; // models remembered on this device
const TYPE_LABEL = { PK: 'PEAK', LSQ: 'LOW SHELF', HSQ: 'HIGH SHELF', LP: 'LOW-PASS', HP: 'HIGH-PASS', NO: 'NOTCH' };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

let ctx = null;             // {S, GRID, GEO, el, toast, curveFor, rigOf, targets, redraw}
const eqs = new Map();      // itemId -> {filters, on}; entries are replaced, never mutated
const undo = [], redo = []; // {id, before, after, tag, t}
let curId = null;           // the curve being edited
let selected = -1;          // highlighted filter

/* ---------------- store ---------------- */
const readStore = () => {
  try { const o = JSON.parse(localStorage.getItem(STORE)); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
};
/* writes only the edited curve, so opening someone's share link never
   replaces the EQ this device has saved for the same model */
function save(id) {
  const all = readStore();
  delete all[id];
  const e = eqs.get(id);
  if (e?.filters.length) all[id] = { f: packFilters(e.filters), on: e.on ? 1 : 0 };
  for (const old of Object.keys(all).slice(0, -STORE_MAX)) delete all[old];
  try { localStorage.setItem(STORE, JSON.stringify(all)); } catch {}
}
function load(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const [id, e] of Object.entries(obj)) {
    const filters = unpackFilters(e?.f);
    if (filters.length) eqs.set(id, { filters, on: e.on !== 0 });
  }
}

const memo = new WeakMap(); // filters array -> response on GRID
/* dB to add to a raw curve, or null when it has no active EQ */
export function eqGridFor(id) {
  const e = eqs.get(id);
  if (!e?.on || !e.filters.some(f => f.on)) return null;
  if (!memo.has(e.filters)) memo.set(e.filters, eqResponse(e.filters, ctx.GRID));
  return memo.get(e.filters);
}
export const isEqTarget = id => id === curId;

/* share links carry the EQ of the curves they show */
export function eqShareState(ids) {
  const out = {};
  for (const id of ids) {
    const e = eqs.get(id);
    if (e?.filters.length) out[id] = { f: packFilters(e.filters), on: e.on ? 1 : 0 };
  }
  return Object.keys(out).length ? out : undefined;
}
export const adoptEqShare = load;

/* ---------------- edits ---------------- */
function put(id, e) {
  if (e) eqs.set(id, e); else eqs.delete(id);
  save(id);
}
/* repeated edits with the same tag (one drag, a burst of arrow keys) undo as one */
function commit(filters, { on, tag = null } = {}) {
  const before = eqs.get(curId) || null;
  const after = { filters, on: on ?? before?.on ?? true };
  const last = undo[undo.length - 1];
  if (tag && last && last.tag === tag && last.id === curId && Date.now() - last.t < 1000) {
    last.after = after; last.t = Date.now();
  } else {
    undo.push({ id: curId, before, after, tag, t: Date.now() });
    if (undo.length > 100) undo.shift();
  }
  redo.length = 0;
  put(curId, after);
  ctx.redraw();
}
function step(from, to, side) {
  /* skip edits of curves that have since left the graph */
  let h;
  do { h = from.pop(); } while (h && !ctx.S.active.has(h.id));
  if (!h) return;
  h.tag = null;
  to.push(h);
  curId = h.id;
  put(h.id, h[side]);
  selected = -1;
  ctx.redraw();
}
const filtersNow = () => eqs.get(curId)?.filters || [];
function patch(i, change, tag) {
  commit(filtersNow().map((f, k) => {
    if (k !== i) return f;
    const n = { ...f, ...change };
    return tidy({ ...n, freq: clamp(n.freq, LIMITS.freq), gain: clamp(n.gain, LIMITS.gain), q: clamp(n.q, LIMITS.q) });
  }), { tag });
}

/* ---------------- AutoEQ ---------------- */
/* reference targets for this category first, then the other curves on the graph */
function goals(a) {
  const rig = ctx.rigOf(a), out = [];
  for (const ref of ctx.targets()) {
    const rigs = Object.keys(ref.rigs);
    const r = rigs.includes(rig) ? rig : rigs[0];
    out.push({ id: `t:${ref.id}`, label: r === rig ? ref.label : t('{goal} ({rig} RIG)', { goal: ref.label, rig: r }), match: r === rig, on: ref.on, load: () => ref.load(r), show: ref.show });
  }
  for (const b of ctx.S.active.values()) {
    if (b === a) continue;
    out.push({ id: `c:${b.item.id}`, label: `${b.num} · ${b.item.disp} — ${b.item.db.name}`, match: ctx.rigOf(b) === rig, load: async () => b.grid });
  }
  return out;
}
/* light smoothing keeps AutoEQ from chasing measurement ripple */
const soft = g => smoothCurve(g, 4);

async function runAuto() {
  const id = curId, a = ctx.S.active.get(id);
  const goal = a && goals(a).find(g => g.id === $('#eq-goal').value);
  if (!goal) return;
  const btn = $('#eq-auto');
  btn.disabled = true;
  try {
    const target = await goal.load();
    if (!target?.length) { ctx.toast(t('TARGET DID NOT LOAD — TRY AGAIN'), true); return; }
    if (curId !== id || !ctx.S.active.has(id)) return; // user moved on while it loaded
    const filters = autoEq(soft(a.grid), soft(target), ctx.GRID, {
      maxFilters: +$('#eq-n').value, freqMax: +$('#eq-top').value,
    });
    if (!filters.length) { ctx.toast(t('ALREADY MATCHES THIS TARGET')); return; }
    goal.show?.();
    selected = -1;
    commit(filters, { on: true });
    if (goal.match) ctx.toast(t('AUTOEQ DONE — {n} FILTERS', { n: filters.length }));
    else ctx.toast(t('DIFFERENT RIGS — TREAT THIS EQ AS A ROUGH GUIDE'), true);
  } finally { btn.disabled = false; }
}

/* "RMS 2.5 → 0.5 dB": how far the curve is from the chosen goal */
let scoreGen = 0;
async function renderScore(a) {
  const out = $('#eq-score'), gen = ++scoreGen;
  const goal = a && goals(a).find(g => g.id === $('#eq-goal').value);
  if (!goal) { out.textContent = ''; return; }
  const target = await goal.load().catch(() => null);
  if (gen !== scoreGen) return;
  if (!target?.length) { out.textContent = ''; return; }
  const raw = matchRms(a.grid, target, ctx.GRID);
  const d = eqGridFor(a.item.id);
  const now = d ? matchRms(a.grid.map((v, i) => v + d[i]), target, ctx.GRID) : null;
  out.textContent = now == null
    ? t('OFF TARGET BY {db} dB', { db: raw.toFixed(1) })
    : t('OFF TARGET BY {db} dB → {eq} dB WITH EQ', { db: raw.toFixed(1), eq: now.toFixed(1) });
}

/* ---------------- panel ---------------- */
function fill(sel, rows, keep) {
  const want = keep ?? sel.value;
  sel.textContent = '';
  for (const [value, text] of rows) sel.append(ctx.el('option', { value, text }));
  if (rows.some(r => r[0] === want)) sel.value = want;
}

function renderRows(filters) {
  const body = $('#eq-rows');
  /* rebuild only when the count changes: replacing a row would steal focus
     from the field the user just tabbed into */
  if (body.children.length !== filters.length) {
    body.textContent = '';
    filters.forEach((_, i) => {
      const num = (key, label, attrs) => ctx.el('td', {}, [ctx.el('input', {
        class: 'inp eq-num', type: 'number', inputmode: 'decimal', 'data-k': key, 'aria-label': label, ...attrs,
        onchange: e => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) patch(i, { [key]: v }); else renderEq();
        },
      })]);
      body.append(ctx.el('tr', { onpointerdown: () => select(i), onfocusin: () => select(i) }, [
        ctx.el('td', {}, [ctx.el('button', { class: 'eq-on', type: 'button', role: 'switch', onclick: () => patch(i, { on: !filtersNow()[i].on }) })]),
        ctx.el('td', {}, [ctx.el('select', {
          class: 'inp inp-sel eq-type', 'aria-label': t('Type, filter {i}', { i: i + 1 }), onchange: e => patch(i, { type: e.target.value }),
        }, FILTER_TYPES.map(k => ctx.el('option', { value: k, text: t(TYPE_LABEL[k]) })))]),
        num('freq', t('Frequency in Hz, filter {i}', { i: i + 1 }), { min: LIMITS.freq[0], max: LIMITS.freq[1], step: 'any' }),
        num('gain', t('Gain in dB, filter {i}', { i: i + 1 }), { min: LIMITS.gain[0], max: LIMITS.gain[1], step: 'any' }),
        num('q', t('Q, filter {i}', { i: i + 1 }), { min: LIMITS.q[0], max: LIMITS.q[1], step: 'any' }),
        ctx.el('td', {}, [ctx.el('button', {
          class: 'lg-x', type: 'button', text: '✕', 'aria-label': t('Remove filter {i}', { i: i + 1 }),
          onclick: () => { selected = -1; commit(filtersNow().filter((_, k) => k !== i)); },
        })]),
      ]));
    });
  }
  [...body.children].forEach((tr, i) => {
    const f = filters[i];
    tr.classList.toggle('hl', i === selected);
    tr.classList.toggle('dim', !f.on);
    const on = tr.querySelector('.eq-on');
    on.textContent = String(i + 1);
    on.setAttribute('aria-checked', String(f.on));
    on.setAttribute('aria-label', t('Filter {i}', { i: i + 1 }));
    tr.querySelector('.eq-type').value = f.type;
    for (const inp of tr.querySelectorAll('.eq-num')) {
      const k = inp.dataset.k;
      inp.value = String(f[k]);
      if (k === 'gain') inp.disabled = !hasGain(f.type);
    }
  });
}
function select(i) {
  if (selected === i) return;
  selected = i;
  [...$('#eq-rows').children].forEach((tr, k) => tr.classList.toggle('hl', k === i));
  layoutNodes();
}

/* called by app.js after every chart render */
export function renderEq() {
  const { S } = ctx;
  if (!S.active.has(curId)) { curId = S.active.keys().next().value ?? null; selected = -1; }
  const a = S.active.get(curId);
  $('#eq-body').hidden = !a;
  $('#eq-none').hidden = !!a;
  $('#eq-undo').disabled = !undo.some(h => S.active.has(h.id));
  $('#eq-redo').disabled = !redo.some(h => S.active.has(h.id));
  const e = eqs.get(curId), filters = e?.filters || [];
  const bypass = $('#eq-bypass');
  bypass.disabled = !filters.length;
  bypass.setAttribute('aria-pressed', String(!!e?.on && filters.length > 0));
  bypass.textContent = e?.on && filters.length ? t('EQ ON') : t('EQ OFF');
  if (!a) { layoutNodes(); return; }

  fill($('#eq-curve'), [...S.active.values()].map(x => [x.item.id, `${x.num} · ${x.item.disp} — ${x.item.db.name}`]), curId);
  const gs = goals(a), goalSel = $('#eq-goal'), chosen = goalSel.value;
  fill(goalSel, gs.map(g => [g.id, g.label]), chosen);
  /* until the user picks: a target already on the graph, else one for this rig */
  if (!goalSel.dataset.picked || !gs.some(g => g.id === chosen)) {
    const d = gs.find(g => g.on && g.match) || gs.find(g => g.match) || gs[0];
    if (d) goalSel.value = d.id;
  }
  $('#eq-auto').disabled = !gs.length;

  if (selected >= filters.length) selected = -1;
  $('#eq-table').hidden = !filters.length;
  renderRows(filters);
  $('#eq-pre').textContent = t('PREAMP {db} dB', { db: preampFor(filters).toFixed(1) });
  $('#eq-clear').disabled = !filters.length;
  $('#eq-add').disabled = filters.length >= MAX_FILTERS;
  const usable = filters.some(f => f.on);
  $('#eq-copy').disabled = !usable;
  $('#eq-save').disabled = !usable;
  renderScore(a);
  layoutNodes();
}

/* ---------------- draggable points ----------------
   They live in their own svg above the chart and are updated in place, so a
   drag or keyboard focus survives the chart's full redraws. */
const NS = 'http://www.w3.org/2000/svg';
const fOf = px => { const { W, PAD } = ctx.GEO; return 20 * Math.pow(1000, (px - PAD.l) / (W - PAD.l - PAD.r)); };

function layoutNodes() {
  const svg = $('#eq-nodes'), { x, y, W, PAD } = ctx.GEO;
  const a = ctx.S.active.get(curId), e = eqs.get(curId);
  const shown = x && a && e?.on && ctx.visible(a) ? e.filters : [];
  while (svg.children.length > shown.length) svg.lastChild.remove();
  while (svg.children.length < shown.length) svg.append(makeNode(svg.children.length));
  if (!shown.length) return;
  const H = $('#chart').clientHeight;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const base = ctx.curveFor(curId, true);
  shown.forEach((f, i) => {
    const g = svg.children[i];
    /* the point sits at "original curve + this filter's gain", so dragging
       up or down follows the pointer even where filters overlap */
    const cy = clamp(y(valueOnGrid(base, ctx.GRID, f.freq) + f.gain), [PAD.t + 8, H - PAD.b - 8]);
    g.setAttribute('transform', `translate(${x(f.freq).toFixed(1)} ${cy.toFixed(1)})`);
    g.setAttribute('class', `eq-node${i === selected ? ' sel' : ''}${f.on ? '' : ' off'}`);
    g.style.setProperty('--c', a.color);
    g.setAttribute('aria-label', t('Filter {i}, {type}. Arrow keys move it, Delete removes it', { i: i + 1, type: t(TYPE_LABEL[f.type]).toLowerCase() }));
    g.setAttribute('aria-valuenow', String(f.gain));
    g.setAttribute('aria-valuetext', t('{f} hertz, {g} decibels', { f: f.freq, g: f.gain }));
  });
}

function makeNode(i) {
  const g = document.createElementNS(NS, 'g');
  for (const [k, v] of Object.entries({ tabindex: 0, role: 'slider', 'aria-valuemin': LIMITS.gain[0], 'aria-valuemax': LIMITS.gain[1] })) g.setAttribute(k, v);
  const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const label = mk('text', { 'text-anchor': 'middle', y: 3.5 });
  label.textContent = String(i + 1);
  g.append(mk('circle', { r: 18, class: 'eq-hit' }), mk('circle', { r: 9, class: 'eq-dot' }), label);

  let drag = null, frame = 0;
  /* browsers ignore touch-action on elements inside an svg, so stop the page
     from scrolling under a dragged point here */
  g.addEventListener('touchstart', ev => ev.preventDefault(), { passive: false });
  g.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    const f = filtersNow()[i];
    drag = { px: ev.clientX, py: ev.clientY, x0: ctx.GEO.x(f.freq), g0: f.gain, tag: `drag${Date.now()}` };
    g.setPointerCapture(ev.pointerId);
    select(i);
  });
  g.addEventListener('pointermove', ev => {
    if (!drag) return;
    drag.ev = ev;
    if (!frame) frame = requestAnimationFrame(apply);
  });
  const apply = () => {
    frame = 0;
    if (!drag?.ev || !filtersNow()[i]) return;
    const perDb = Math.abs(ctx.GEO.y(1) - ctx.GEO.y(0));
    patch(i, { freq: fOf(drag.x0 + drag.ev.clientX - drag.px), gain: drag.g0 - (drag.ev.clientY - drag.py) / perDb }, drag.tag);
  };
  const end = () => { if (frame) { cancelAnimationFrame(frame); apply(); } drag = null; };
  g.addEventListener('pointerup', end);
  g.addEventListener('pointercancel', end);
  g.addEventListener('focus', () => select(i));
  g.addEventListener('keydown', ev => {
    const f = filtersNow()[i], big = ev.shiftKey;
    const move = {
      ArrowUp: { gain: f.gain + (big ? 1 : 0.1) }, ArrowDown: { gain: f.gain - (big ? 1 : 0.1) },
      ArrowRight: { freq: f.freq * (big ? 1.1 : 1.01) + 0.1 }, ArrowLeft: { freq: f.freq / (big ? 1.1 : 1.01) - 0.1 },
    }[ev.key];
    if (move) { ev.preventDefault(); patch(i, move, `key${i}`); }
    else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); selected = -1; commit(filtersNow().filter((_, k) => k !== i)); }
  });
  return g;
}

/* ---------------- import / export ---------------- */
const exportText = () => { const x = EXPORTS.find(e => e.id === $('#eq-fmt').value); return { file: x.file, text: x.build(filtersNow()) }; };

function importText(text) {
  if (!ctx.S.active.has(curId)) return;
  try {
    const { filters, skipped } = parseEq(text);
    selected = -1;
    commit(filters, { on: true });
    $('#eq-import').hidden = true;
    $('#eq-paste').value = '';
    ctx.toast(skipped
      ? t('{n} FILTERS IMPORTED · {bad} SKIPPED', { n: filters.length, bad: skipped })
      : t('{n} FILTERS IMPORTED', { n: filters.length }), skipped > 0);
  } catch (e) { ctx.toast(t(e.message), true); }
}

/* ---------------- wiring ---------------- */
export function initEq(context) {
  ctx = context;
  load(readStore());
  fill($('#eq-fmt'), EXPORTS.map(e => [e.id, e.label]));
  const on = (sel, ev, fn) => $(sel).addEventListener(ev, fn);

  on('#eq-curve', 'change', e => { curId = e.target.value; selected = -1; ctx.redraw(); });
  on('#eq-goal', 'change', e => { e.target.dataset.picked = '1'; renderEq(); });
  on('#eq-auto', 'click', runAuto);
  on('#eq-undo', 'click', () => step(undo, redo, 'before'));
  on('#eq-redo', 'click', () => step(redo, undo, 'after'));
  on('#eq-bypass', 'click', () => commit(filtersNow(), { on: !eqs.get(curId).on }));
  on('#eq-clear', 'click', () => { selected = -1; commit([]); });
  on('#eq-add', 'click', () => {
    selected = filtersNow().length;
    commit([...filtersNow(), { type: 'PK', freq: 1000, gain: 0, q: 1, on: true }], { on: true });
  });
  on('#eq-copy', 'click', async () => {
    try { await navigator.clipboard.writeText(exportText().text); ctx.toast(t('EQ COPIED')); }
    catch { ctx.toast(t('COPY BLOCKED BY THE BROWSER — USE DOWNLOAD'), true); }
  });
  on('#eq-save', 'click', () => {
    const { file, text } = exportText();
    const model = ctx.S.active.get(curId).item.disp.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'EQ';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    ctx.el('a', { href: url, download: `${model} ${file}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  on('#eq-open', 'click', () => { const b = $('#eq-import'); b.hidden = !b.hidden; if (!b.hidden) $('#eq-paste').focus(); });
  on('#eq-apply', 'click', () => importText($('#eq-paste').value));
  on('#eq-file', 'change', async e => {
    const f = e.target.files[0];
    e.target.value = ''; // picking the same file again must fire change
    if (!f) return;
    if (f.size > 512 * 1024) { ctx.toast(t('FILE TOO LARGE FOR AN EQ'), true); return; }
    importText(await f.text());
  });
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); step(undo, redo, 'before'); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); step(redo, undo, 'after'); }
  });
}
/* the EQ being edited, for listening; null without a curve or when bypassed */
export function currentEq() {
  if (!ctx.S.active.has(curId)) return null;
  const e = eqs.get(curId);
  return { filters: e?.on ? e.filters : [] };
}
/* for EQs that come from a dongle; one undo step like any other edit */
export function replaceEq(filters) {
  if (!ctx.S.active.has(curId)) return;
  selected = -1;
  commit(filters, { on: true });
}
export const hasEq = id => !!eqGridFor(id);
