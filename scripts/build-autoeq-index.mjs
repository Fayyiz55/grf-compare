#!/usr/bin/env node
/* Builds public/autoeq.json: the models from the AutoEq project whose
   reviewers do not publish on squig.link. Only names are stored; curves are
   fetched on demand from the exact commit the names were read from.

   Usage:
     git clone --depth 1 --filter=blob:none --no-checkout https://github.com/jaakkopasanen/AutoEq
     node scripts/build-autoeq-index.mjs path/to/AutoEq */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = process.argv[2];
if (!repo) { console.error('usage: build-autoeq-index.mjs <AutoEq clone>'); process.exit(1); }
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });

/* rig of in-ear and earbud data. HEAD acoustics HMS II.3 ears read differently
   from both 711 couplers and the 5128, so they get their own class. */
const SOURCES = {
  'oratory1990': { name: 'oratory1990', rig: '711', harman: true }, // GRAS, the rig family Harman used
  'rtings': { name: 'RTINGS.com', rig: 'hms' },
  'Rtings': { name: 'RTINGS.com', rig: 'hms' },
  'Innerfidelity': { name: 'Innerfidelity', rig: 'hms' },
  'Headphone.com Legacy': { name: 'Headphone.com Legacy', rig: 'hms' },
  'HypetheSonics': { name: 'HypetheSonics', rig: '711' },
  'Kuulokenurkka': { name: 'Kuulokenurkka', rig: '711' },
};
const TYPE = { 'in-ear': 'IEMs', 'over-ear': 'Headphones', earbud: 'Earbuds' };

const commit = git('rev-parse', 'HEAD').trim();
const dbs = new Map();
for (const path of git('ls-tree', '-r', '-z', '--name-only', 'HEAD', 'measurements').split('\0')) {
  const m = path.match(/^measurements\/([^/]+)\/data\/(in-ear|over-ear|earbud)\/(?:([^/]+)\/)?([^/]+)\.csv$/);
  const src = m && SOURCES[m[1]];
  if (!src) continue;
  const [, folder, form, sub, model] = m;
  const is5128 = /5128/.test(sub || '');
  const type = is5128 && form === 'in-ear' ? '5128' : TYPE[form];
  const rig = form === 'over-ear' ? 'hp' : is5128 ? '5128' : src.rig;
  const id = `${src.name}|${type}|${rig}`;
  if (!dbs.has(id)) dbs.set(id, { name: src.name, type, rig, harman: !!src.harman, dirs: {} });
  const dir = `${folder}/data/${form}${sub ? `/${sub}` : ''}`;
  (dbs.get(id).dirs[dir] ||= []).push(model);
}
const out = { commit, dbs: [...dbs.values()] };
writeFileSync(fileURLToPath(new URL('../public/autoeq.json', import.meta.url)), JSON.stringify(out) + '\n');
for (const d of out.dbs) console.log(String(Object.values(d.dirs).flat().length).padStart(5), d.name, d.type, d.rig);
