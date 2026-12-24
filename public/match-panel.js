/* match-panel.js — the MATCH & RANK panel: scores every visible curve against
   a target or another curve, and ranks the enabled databases by closeness. */
import { matchRms } from './eq-core.js';
import { fitScore, harmanScore, bandDiffs, rankByFit, sampleEvenly, csvRow } from './score-core.js';
import { smoothCurve } from './fr-core.js';
import { eqGridFor } from './eq-panel.js';
import { t } from './i18n.js';

const $ = s => document.querySelector(s);
const PARALLEL = 6;  // requests stay gentle on the reviewers' sites
const TOP = 25;
const HARMAN = { 'harman-ie-2019': ['711', 'in-ear'], 'harman-hp': ['hp', 'over-ear'] };

let ctx = null;      // {S, GRID, BANDS, el, toast, rigOf, rigOfItem, visible, targets, pool, measure, add}
let ranked = [];     // last ranking, best first
let job = null;      // {stop} while a scan runs

/* what curves can be compared to. load(rig) gives the version for that rig */
function goals() {
  const refs = ctx.targets().map(ref => ({
    id: `t:${ref.id}`, label: ref.label, on: ref.on, rigs: Object.keys(ref.rigs),
    load: rig => ref.load(ref.rigs[rig] ? rig : Object.keys(ref.rigs)[0]),
    /* not for earbuds, nor for AutoEq dbs measured on other rigs than Harman's */
    harman: (rig, db) => HARMAN[ref.id]?.[0] === rig && db.type !== 'Earbuds' && db.harman !== false ? HARMAN[ref.id][1] : null,
  }));
  const curves = [...ctx.S.active.values()].map(a => ({
    id: `c:${a.item.id}`, label: `${a.num} · ${a.item.disp} — ${a.item.db.name}`, itemId: a.item.id,
    rigs: [ctx.rigOf(a)], load: async () => a.grid, harman: () => null,
  }));
  return [...refs, ...curves];
}
const goalNow = () => goals().find(g => g.id === $('#mt-goal').value);

/* ---------------- scores of the curves on the graph ---------------- */
let gen = 0, timer = 0;
/* called after every chart render; a drag renders many times a second */
export function renderMatch() { clearTimeout(timer); timer = setTimeout(draw, 60); }

/* kept as a function so a language switch can write it again */
let note = null;
function setNote(fn) { note = fn; $('#rk-note').textContent = fn(); }

async function draw() {
  if (note) setNote(note);
  const mine = ++gen, sel = $('#mt-goal'), gs = goals(), keep = sel.value;
  sel.textContent = '';
  for (const g of gs) sel.append(ctx.el('option', { value: g.id, text: g.label }));
  if (sel.dataset.picked && gs.some(g => g.id === keep)) sel.value = keep;
  else {
    const rigs = new Set([...ctx.S.active.values()].filter(ctx.visible).map(ctx.rigOf));
    const alone = ctx.S.active.size === 1; // a lone curve compared to itself says nothing
    const fits = g => !(alone && g.itemId) && (!rigs.size || g.rigs.some(r => rigs.has(r)));
    sel.value = (gs.find(g => g.on && fits(g)) || gs.find(fits) || gs[0])?.id ?? '';
  }
  const goal = goalNow();
  $('#rk-go').disabled = !goal && !job;
  const rows = [];
  if (goal) {
    for (const a of ctx.S.active.values()) {
      if (!ctx.visible(a) || a.item.id === goal.itemId) continue;
      const rig = ctx.rigOf(a);
      const target = await goal.load(rig).catch(() => null);
      if (mine !== gen) return;
      if (target?.length) rows.push(scoreRow(a, rig, target, goal));
    }
  }
  $('#mt-rows').replaceChildren(...rows);
  $('#mt-none').hidden = rows.length > 0;
}

const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);

function scoreRow(a, rig, target, goal) {
  const { el, GRID, BANDS } = ctx;
  const eq = eqGridFor(a.item.id);
  const vals = eq ? a.grid.map((v, i) => v + eq[i]) : a.grid;
  const before = fitScore(matchRms(a.grid, target, GRID)), rms = matchRms(vals, target, GRID);
  const kind = goal.rigs.includes(rig) && a.grid.full ? goal.harman(rig, a.item.db) : null;
  const harman = v => Math.max(0, Math.min(100, Math.round(harmanScore(v, target, GRID, kind))));

  const facts = [t('OFF BY {db} dB', { db: rms.toFixed(1) })];
  if (kind) facts.push(t('HARMAN PREFERENCE {s}', { s: `${eq ? `${harman(a.grid)} → ` : ''}${harman(vals)}` }));
  if (!goal.rigs.includes(rig)) facts.push(t('DIFFERENT RIG — ROUGH GUIDE ONLY'));

  const diffs = bandDiffs(vals, target, GRID, BANDS);
  return el('div', { class: 'mt-row' }, [
    el('div', { class: 'mt-head' }, [
      el('span', { class: 'sw', style: `background:${a.color}` }),
      el('span', { class: 'mt-name', text: `${a.item.disp} — ${a.item.db.name}` }),
      el('span', { class: 'mt-score', text: eq ? `${before} → ${fitScore(rms)}` : String(before), 'aria-label': eq ? t('Match {s} out of 100, {eq} with EQ', { s: before, eq: fitScore(rms) }) : t('Match {s} out of 100', { s: before }) }),
    ]),
    el('div', { class: 'mt-facts', text: facts.join(' · ') }),
    el('div', { class: 'mt-bands' }, BANDS.map(([, , full, short], i) => {
      const d = Math.abs(diffs[i]) < 0.05 ? 0 : diffs[i];
      const side = Math.abs(d) < 1 ? 'ok' : d > 0 ? 'more' : 'less';
      return el('span', {
        class: `mt-band ${side}`, style: `--a:${Math.round(Math.min(1, Math.abs(d) / 6) * 60)}%`,
        title: `${t(full)}: ${signed(d)} dB`,
      }, [el('small', { text: t(short) }), signed(d)]);
    })),
  ]);
}

/* ---------------- ranking ---------------- */
async function runRank() {
  if (job) { job.stop = true; return; }
  const goal = goalNow();
  if (!goal) return;
  const words = $('#rk-q').value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const pool = ctx.pool().filter(it => goal.rigs.includes(ctx.rigOfItem(it)) && it.id !== goal.itemId
    && words.every(w => `${it.fullName} ${it.db.name}`.toLowerCase().includes(w)));
  if (!pool.length) {
    ranked = []; renderRanked(null);
    setNote(() => words.length ? t('NO MODELS MATCH THIS FILTER.') : t('NO {rig} DATABASE IS ENABLED.', { rig: goal.rigs.join(' / ').toUpperCase() }));
    return;
  }
  const list = sampleEvenly(pool, Number($('#rk-n').value));
  const me = job = { stop: false };
  const btn = $('#rk-go');
  btn.textContent = t('STOP');
  const found = [];
  let next = 0, done = 0;
  const work = async () => {
    while (!me.stop && next < list.length) {
      const it = list[next++];
      try { found.push({ it, vals: await ctx.measure(it) }); } catch { /* listed, but the file is missing */ }
      done++;
      setNote(() => t('MEASURING {i} / {n}…', { i: done, n: list.length }));
    }
  };
  try {
    await Promise.all(Array.from({ length: PARALLEL }, work));
    /* reviewers' files differ per rig, so each model meets its rig's target */
    const out = [];
    for (const rig of goal.rigs) {
      const some = found.filter(x => ctx.rigOfItem(x.it) === rig);
      if (!some.length) continue;
      const target = await goal.load(rig).catch(() => null);
      if (!target?.length) { ctx.toast(t('TARGET DID NOT LOAD — TRY AGAIN'), true); continue; }
      out.push(...rankByFit(some, target, ctx.GRID).map(x => ({
        it: x.it, rig, rms: x.rms, bands: bandDiffs(smoothCurve(x.vals, 4), target, ctx.GRID, ctx.BANDS),
      })));
    }
    ranked = out.sort((a, b) => a.rms - b.rms);
    renderRanked(goal);
    const failed = done - found.length;
    setNote(() => [
      me.stop && t('STOPPED'),
      t('{n} OF {all} MODELS SCORED', { n: ranked.length, all: pool.length }),
      failed && t('{n} HAD NO DATA', { n: failed }),
      pool.length > list.length && t('RAISE THE LIMIT OR ADD A FILTER TO COVER MORE'),
    ].filter(Boolean).join(' · '));
  } finally {
    job = null;
    btn.textContent = t('RANK');
  }
}

function renderRanked(goal) {
  const { el, S } = ctx;
  $('#rk-csv').hidden = !ranked.length;
  $('#rk-csv').dataset.goal = goal?.label || '';
  $('#rk-list').replaceChildren(...ranked.slice(0, TOP).map((r, i) => el('li', { class: 'lib-item' }, [
    el('span', { class: 'rk-pos', text: String(i + 1) }),
    el('button', {
      class: 'lib-add', type: 'button', text: S.active.has(r.it.id) ? '✓' : '+',
      'aria-label': t('Overlay {model} from {reviewer}', { model: r.it.fullName, reviewer: r.it.db.name }),
      onclick: async e => { const b = e.currentTarget; await ctx.add(r.it); b.textContent = S.active.has(r.it.id) ? '✓' : '+'; },
    }),
    el('span', { class: 'lib-name' }, [r.it.fullName, el('small', { text: ` ${r.it.db.name}` })]),
    el('span', { class: 'count', text: `${r.rms.toFixed(1)} dB` }),
    el('span', { class: 'mt-score', text: String(fitScore(r.rms)) }),
  ])));
}

function saveCsv() {
  const head = ['rank', 'model', 'reviewer', 'rig', 'match', 'off_by_db', ...ctx.BANDS.map(b => `${b[2].toLowerCase().replace(/ /g, '_')}_db`)];
  const text = [head, ...ranked.map((r, i) => [i + 1, r.it.fullName, r.it.db.name, r.rig, fitScore(r.rms), r.rms.toFixed(2), ...r.bands.map(b => b.toFixed(1))])]
    .map(csvRow).join('\r\n');
  const name = $('#rk-csv').dataset.goal.replace(/[^\p{L}\p{N} _-]+/gu, '').trim();
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv' }));
  ctx.el('a', { href: url, download: `ranking ${name}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function initMatch(context) {
  ctx = context;
  $('#mt-goal').addEventListener('change', e => { e.target.dataset.picked = '1'; draw(); });
  $('#rk-go').addEventListener('click', runRank);
  $('#rk-csv').addEventListener('click', saveCsv);
  $('#rk-q').addEventListener('keydown', e => { if (e.key === 'Enter' && !job) runRank(); });
}
