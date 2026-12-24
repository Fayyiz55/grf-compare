#!/usr/bin/env node
'use strict';
/* GRF Compare server — zero dependencies. Port 3020.
   - static files from public/ (index.html gets canonical + og/twitter
     tags stamped in at serve time — a static copy can't know its URL)
   - /robots.txt /sitemap.xml /llms.txt → discovery files, absolute URLs
     derived from the request host (or SITE_ORIGIN when pinned)
   - /api/sites  → squig.link site index (cached)
   - /api/fetch?u=<https url> → cached proxy for squig.link data
     (hosts whitelisted to *.squig.link / squig.link / *.hangout.audio /
      altDomains announced in the sites index), disk-cached, stale-serving */

import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3020;
const PUB = path.join(__dirname, 'public');
const CACHE = path.join(__dirname, 'cache');
const SITES_URL = 'https://squig.link/squigsites.json';
/* pin the public origin (canonical, og:url, sitemap) when behind a proxy or
   serving a domain the Host header doesn't reflect — e.g. SITE_ORIGIN=https://grf.example.com */
const SITE_ORIGIN = (process.env.SITE_ORIGIN || '').replace(/\/+$/, '');
/* when the app is mounted inside another site: where its "back to site" strip
   links, e.g. HOME_URL=/ . Unset = no strip. */
const HOME_URL = /^(\/(?!\/)|https?:\/\/)/.test(process.env.HOME_URL || '') ? process.env.HOME_URL : '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

fs.mkdirSync(CACHE, { recursive: true });

/* ---------- cache ---------- */
const sha1 = s => crypto.createHash('sha1').update(s).digest('hex');
const cachePath = url => path.join(CACHE, sha1(url) + '.cache');

function cacheRead(url) {
  try { return JSON.parse(fs.readFileSync(cachePath(url), 'utf8')); } catch { return null; }
}
function cacheWrite(url, obj) {
  try { fs.writeFileSync(cachePath(url), JSON.stringify(obj)); } catch {}
}

/* ---------- upstream fetch (redirect-following, timeout) ---------- */
const MAX_UPSTREAM_BYTES = 24 * 1024 * 1024;

/* bound concurrent upstream connections — a burst of /api/model scans must
   not open hundreds of sockets against squig.link (or starve this process).
   Declared before refreshWhitelist() runs below: a cold cache makes its first
   fetch reach withConnSlot synchronously, and a later const would be TDZ-dead. */
const MAX_UPSTREAM_CONN = 16;
let upActive = 0;
const upWaiters = [];
async function withConnSlot(fn) {
  if (upActive >= MAX_UPSTREAM_CONN) await new Promise(r => upWaiters.push(r));
  upActive++;
  try { return await fn(); }
  finally { upActive--; const wake = upWaiters.shift(); if (wake) wake(); }
}

/* ---------- whitelist ---------- */
let allowedHosts = new Set(['squig.link']);

function hostAllowed(hostname) {
  if (allowedHosts.has(hostname)) return true;
  for (const suffix of ['squig.link', 'hangout.audio']) {
    if (hostname === suffix || hostname.endsWith('.' + suffix)) return true;
  }
  return false;
}

/* GitHub hosts everything, so only the AutoEq measurements pass there */
function urlAllowed(u) {
  if (u.hostname === 'raw.githubusercontent.com')
    return /^\/jaakkopasanen\/AutoEq\/[0-9a-f]{40}\/measurements\//.test(u.pathname);
  return hostAllowed(u.hostname);
}

function refreshWhitelist() {
  return proxyFetch(SITES_URL, 60 * 60 * 1000).then(({ body }) => {
    const sites = JSON.parse(body.toString('utf8'));
    const set = new Set(['squig.link']);
    for (const s of sites) {
      if (s.altDomain) { try { set.add(new URL(s.altDomain).hostname); } catch {} }
      if (s.urlType === 'subdomain' && s.username) set.add(s.username + '.squig.link');
      if (s.urlType === 'root') set.add('squig.link');
    }
    allowedHosts = set;
    console.log(`[whitelist] ${set.size} hosts`);
  }).catch(e => console.warn('[whitelist] refresh failed:', e.message));
}
refreshWhitelist();
setInterval(refreshWhitelist, 60 * 60 * 1000).unref();

/* prune disk-cache entries older than the longest TTL (TTL_TXT, 7 days) —
   cache/ grows one file per distinct ?u= and would otherwise never shrink */
function sweepCache() {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  try {
    for (const f of fs.readdirSync(CACHE)) {
      const fp = path.join(CACHE, f);
      try { if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp); } catch {}
    }
  } catch {}
}
setInterval(sweepCache, 60 * 60 * 1000).unref();

function getOnce(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' },
    }, res => {
      const chunks = [];
      let total = 0;
      res.on('data', c => {
        total += c.length;
        if (total > MAX_UPSTREAM_BYTES) { req.destroy(new Error('upstream response too large')); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function upstream(url, { timeout = 15000 } = {}) {
  let target = url;
  for (let hop = 0; hop < 4; hop++) {
    const r = await withConnSlot(() => getOnce(target, timeout));
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      const loc = new URL(r.headers.location, target);
      /* every hop must re-pass the same gates as the original request —
         otherwise one open redirect turns the proxy into an intranet pivot */
      if (loc.protocol !== 'https:') throw new Error(`insecure redirect to ${loc.protocol}//${loc.host}`);
      if (!urlAllowed(loc)) throw new Error(`redirect host not allowed: ${loc.hostname}`);
      target = loc.href;
      continue;
    }
    if (r.status < 200 || r.status >= 400) throw new Error(`upstream ${r.status} for ${target}`);
    return r.body;
  }
  throw new Error('too many redirects');
}

async function proxyFetch(url, ttlMs) {
  const hit = cacheRead(url);
  if (hit && Date.now() - hit.t < ttlMs) return { body: Buffer.from(hit.b64, 'base64'), ct: hit.ct, cached: true };
  try {
    const body = await upstream(url);
    const ct = /\.(txt|csv)$/.test(url) ? 'text/plain; charset=utf-8' :
      /\.json($|\?)/.test(url) ? 'application/json; charset=utf-8' :
      (hit && hit.ct) || 'application/octet-stream';
    cacheWrite(url, { t: Date.now(), ct, b64: body.toString('base64') });
    return { body, ct, cached: false };
  } catch (e) {
    if (hit) return { body: Buffer.from(hit.b64, 'base64'), ct: hit.ct, cached: true, stale: true };
    throw e;
  }
}

/* concise request log for /api routes */
function logApi(method, p, status, extra = '') {
  console.log(`[api] ${method} ${p} ${status}${extra}`);
}

/* ---------- aggregate model lookup (/api/model) ----------
   Scans every reviewer's phone_book (disk-cached like /api/fetch), finds a
   model by name across ALL reviewers, and returns every matching curve.
   Parsed books/texts are memoized against the cache entry timestamp so a
   warm scan is memory-speed; cold fetches run through a bounded pool. */
const bookMemo = new Map();  // bookUrl -> { stamp, book }
const txtMemo = new Map();   // txtUrl  -> { stamp, points }
const inFlight = new Map();  // anyUrl -> Promise

function siteBase(s) {
  if (s.urlType === 'subdomain' && s.username) return `https://${s.username}.squig.link/`;
  if (s.urlType === 'altDomain' && s.altDomain) return s.altDomain.replace(/\/+$/, '') + '/';
  if (s.urlType === 'labFolder' && s.username) return `https://squig.link/lab/${s.username}/`;
  return 'https://squig.link/';
}

async function pooled(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}

function parsePoints(txt) {
  const out = [];
  for (const line of txt.split(/\r?\n/)) {
    const s = line.trim();
    if (!/^\d/.test(s)) continue;
    const p = s.split(/[\s,\t]+/).map(Number);
    if (p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && out.length < 20000) {
      out.push([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
    }
  }
  return out;
}

/* cached-mode book: disk only, zero upstream — instant, deterministic */
function cachedBook(url) {
  const meta = cacheRead(url);
  if (!meta) return null;
  const hit = bookMemo.get(url);
  if (hit && hit.stamp === meta.t) return hit.book;
  try {
    const book = JSON.parse(Buffer.from(meta.b64, 'base64').toString('utf8'));
    bookMemo.set(url, { stamp: meta.t, book });
    return book;
  } catch { return null; }
}

/* full-mode book: proxyFetch (warms the disk cache), memoized parse */
function fetchedBook(url) {
  const meta = cacheRead(url);
  const hit = bookMemo.get(url);
  if (hit && meta && hit.stamp === meta.t) return Promise.resolve(hit.book);
  const busy = inFlight.get(url);
  if (busy) return busy;
  const p = (async () => {
    const { body } = await proxyFetch(url, TTL_BOOK);
    const book = JSON.parse(body.toString('utf8'));
    const meta2 = cacheRead(url);
    bookMemo.set(url, { stamp: meta2 ? meta2.t : Date.now(), book });
    return book;
  })().catch(e => ({ error: e.message })).finally(() => inFlight.delete(url));
  inFlight.set(url, p);
  return p;
}

function cachedPoints(url) {
  const meta = cacheRead(url);
  if (!meta) return null;
  const hit = txtMemo.get(url);
  if (hit && hit.stamp === meta.t) return hit.points;
  try {
    const points = parsePoints(Buffer.from(meta.b64, 'base64').toString('utf8'));
    txtMemo.set(url, { stamp: meta.t, points });
    return points;
  } catch { return null; }
}

function fetchedPoints(url, ttlMs) {
  const meta = cacheRead(url);
  const hit = txtMemo.get(url);
  if (hit && meta && hit.stamp === meta.t) return Promise.resolve(hit.points);
  const busy = inFlight.get(url);
  if (busy) return busy;
  const p = (async () => {
    const { body } = await proxyFetch(url, ttlMs);
    const points = parsePoints(body.toString('utf8'));
    const meta2 = cacheRead(url);
    txtMemo.set(url, { stamp: meta2 ? meta2.t : Date.now(), points });
    return points;
  })().catch(e => ({ error: e.message })).finally(() => inFlight.delete(url));
  inFlight.set(url, p);
  return p;
}

/* ---------- http server ---------- */
function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

/* security headers on every response. CSP allows exactly what index.html uses:
   tailwind CDN runtime, google fonts, inline theme script/styles. No
   upgrade-insecure-requests — it would rewrite the page's own http fetches
   on LAN deployments and break /api. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  /* the CDN hosts are here for sw.js: its fetches fall under connect-src */
  "connect-src 'self' https://cdn.tailwindcss.com https://fonts.googleapis.com https://fonts.gstatic.com",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join('; ');
const SECURITY_HEADERS = {
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': CSP,
};

/* HSTS only makes sense over TLS — direct http listeners never set it,
   a terminating proxy announcing x-forwarded-proto=https does */
function applySecurityHeaders(req, res) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (req.socket.encrypted || proto === 'https')
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

/* ---------- discovery: canonical/social stamping + robots/sitemap/llms ----------
   The public origin comes from SITE_ORIGIN when pinned, else from the
   request (forwarding headers first, then Host, then localhost). Values
   reaching HTML are escaped; Host values are shape-checked so a crafted
   header can't inject markup. */
const HOST_SHAPE = /^[a-zA-Z0-9.\-]+(:\d{1,5})?$|^\[[0-9a-fA-F:]+\](:\d{1,5})?$/;
const escAttr = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* Reflect only local/private hosts back into stamped URLs — localhost for
   dev, a LAN IP for the typical direct-serve case. A public hostname arriving
   via a spoofable Host/forwarded header is host-header injection (canonical
   poisoning behind a CDN); public domains must pin SITE_ORIGIN instead. */
function hostIsLocalish(host) {
  const h = host.replace(/:\d{1,5}$/, ''); // optional port, v4 or bracketed v6
  if (/^localhost$/i.test(h) || /\.localhost$/i.test(h) || /\.local$/i.test(h)) return true;
  const m4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m4) {
    const a = +m4[1], b = +m4[2];
    if (a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return true;
  }
  const m6 = /^\[([0-9a-fA-F:]+)\]$/.exec(h);
  if (m6) {
    const s = m6[1].toLowerCase();
    if (s === '::1' || s.startsWith('fe80') || s.startsWith('fd')) return true; // loopback / link-local / ULA
  }
  return false;
}

function originFromReq(req) {
  if (SITE_ORIGIN) return SITE_ORIGIN;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  let host = fwdHost || req.headers.host || '';
  if (!HOST_SHAPE.test(host) || !hostIsLocalish(host)) host = `localhost:${PORT}`;
  return `${proto === 'https' ? 'https' : 'http'}://${host}`;
}

const OG_TITLE = 'GRF Compare — IEM & Headphone FR Overlay Across Reviewers';
const OG_DESC = 'Overlay IEM, headphone and earbud frequency-response curves from every squig.link reviewer on one chart — compare gear measured on different rigs.';

function socialTags(origin) {
  const o = escAttr(origin);
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'GRF Compare',
    alternateName: OG_TITLE,
    url: `${origin}/`,
    description: OG_DESC,
  });
  return [
    `<link rel="canonical" href="${o}/">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="GRF Compare">',
    `<meta property="og:title" content="${escAttr(OG_TITLE)}">`,
    `<meta property="og:description" content="${escAttr(OG_DESC)}">`,
    `<meta property="og:url" content="${o}/">`,
    `<meta property="og:image" content="${o}/icons/og-image.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Three overlaid frequency-response curves on a navy card — the GRF Compare chart">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escAttr(OG_TITLE)}">`,
    `<meta name="twitter:description" content="${escAttr(OG_DESC)}">`,
    `<meta name="twitter:image" content="${o}/icons/og-image.png">`,
    `<script type="application/ld+json">${ld}</script>`,
  ].join('\n  ');
}

let _idxSrc = null, _idxStamp = -1;
function indexPage(origin) {
  const abs = path.join(PUB, 'index.html');
  try {
    const stamp = fs.statSync(abs).mtimeMs;
    if (_idxSrc === null || stamp !== _idxStamp) {
      _idxSrc = fs.readFileSync(abs, 'utf8');
      _idxStamp = stamp;
    }
  } catch { return null; }
  const home = HOME_URL
    ? `<a class="site-strip" href="${escAttr(HOME_URL)}"><span class="site-tag">Terpaling Audio</span><span class="site-back">← Back to site</span></a>`
    : '';
  return _idxSrc.replace('<!--grf-social-->', socialTags(origin)).replace('<!--grf-home-->', home);
}

function robotsTxt(origin) {
  return [
    'User-agent: *',
    'Allow: /',
    '# /api/fetch?u= is an unbounded proxy space - keep it out of crawls',
    'Disallow: /api/fetch',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

function sitemapXml(origin) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${escAttr(origin)}/</loc></url>`,
    '</urlset>',
    '',
  ].join('\n');
}

function llmsTxt(origin) {
  const o = escAttr(origin);
  return `# GRF Compare

> One-chart comparison of IEM, headphone and earbud frequency-response measurements. Aggregates the published measurement libraries of every public squig.link reviewer onto one searchable, overlayable chart, with normalization for fair cross-rig comparison.

Self-hosted, zero-dependency Node app; the page is a PWA and works offline.

- [Web app](${o}/): searchable library across all enabled reviewer databases, Match Matrix (which reviewers measured each model), squig.link-style SVG chart with smoothing, normalization targets (Harman IE 2019, JM-1 DF, …), ±dB zoom and a crosshair inspector.

## HTTP API (JSON, CORS-open)

- [GET /api/sites](${o}/api/sites): reviewer/database index - every supported squig site with its db folders and measurement rigs.
- [GET /api/model?name=...](${o}/api/model?name=X): aggregate lookup - scans every reviewer catalog for a model and returns per-match reviewer, rig, brand/model, measurement file and L/R channel curves as [freq, dB] pairs. Options: data=0 (metadata only), limit (default 40, max 200), types=IEMs,Headphones, books=cached (scan only cached catalogs, zero upstream).
- [GET /api/fetch?u=...](${o}/api/fetch?u=X): cached proxy for whitelisted squig.link / hangout.audio URLs and AutoEq measurement files (https only, disk-cached, stale-serving).
- [GET /healthz](${o}/healthz): liveness.

Measurement data © the respective squig.link reviewers, proxied from their public phone books and measurement .txt files.
`;
}

const TTL_SITES = 6 * 60 * 60 * 1000;
const TTL_BOOK = 6 * 60 * 60 * 1000;
const TTL_TXT = 7 * 24 * 60 * 60 * 1000;

const server = http.createServer(async (req, res) => {
  try {
    applySecurityHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Range',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return send(res, 405, 'GET/HEAD only', { 'Content-Type': 'text/plain', Allow: 'GET, HEAD, OPTIONS' });

    const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = u.pathname;

    if (p === '/api/sites') {
      const { body, ct, cached, stale } = await proxyFetch(SITES_URL, TTL_SITES);
      logApi(req.method, p, 200, cached ? ` (${stale ? 'stale' : 'cache'})` : '');
      return send(res, 200, body, { 'Content-Type': ct, 'Cache-Control': 'no-cache' });
    }

    if (p === '/api/fetch') {
      const target = u.searchParams.get('u');
      if (!target) return send(res, 400, 'missing u', { 'Content-Type': 'text/plain' });
      let parsed;
      try { parsed = new URL(target); } catch { return send(res, 400, 'bad u', { 'Content-Type': 'text/plain' }); }
      if (parsed.protocol !== 'https:')
        return send(res, 400, 'https only', { 'Content-Type': 'text/plain' });
      if (!urlAllowed(parsed))
        return send(res, 403, 'host not allowed', { 'Content-Type': 'text/plain' });
      const ttl = /\.(txt|csv)($|\?)/.test(parsed.pathname) ? TTL_TXT : TTL_BOOK;
      /* fetch/cache the PARSED url: canonical cache keys, and what was
         validated is exactly what gets dialed */
      const { body, ct, cached, stale } = await proxyFetch(parsed.href, ttl);
      logApi(req.method, p, 200, ` ${decodeURIComponent(parsed.pathname.split('/').pop() || '')}${cached ? ` (${stale ? 'stale' : 'cache'})` : ''}`);
      return send(res, 200, body, { 'Content-Type': ct, 'Cache-Control': 'no-cache' });
    }

    if (p === '/api/model') {
      const name = (u.searchParams.get('name') || '').trim();
      if (!name) return send(res, 400, 'missing name (e.g. /api/model?name=Moondrop Variations)', { 'Content-Type': 'text/plain' });
      const wantData = u.searchParams.get('data') !== '0';
      const booksMode = u.searchParams.get('books') === 'cached' ? 'cached' : 'all';
      const limitRaw = Number(u.searchParams.get('limit'));
      const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) && limitRaw > 0 ? Math.round(limitRaw) : 40));
      const typesFlt = (u.searchParams.get('types') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const words = name.toLowerCase().split(/\s+/).filter(Boolean);

      const t0 = Date.now();
      const sites = JSON.parse((await proxyFetch(SITES_URL, TTL_SITES)).body.toString('utf8'));

      /* flatten every reviewer db, same base/folder rules as the app */
      const dbs = [];
      let si = 0;
      for (const site of sites) {
        let di = 0;
        for (const db of site.dbs || []) {
          const type = String(db.type || '');
          if (!typesFlt.length || typesFlt.includes(type.toLowerCase())) {
            const folder = (db.folder === '/' ? '' : (db.folder || '')).replace(/^\//, '');
            const base = siteBase(site);
            dbs.push({ reviewer: site.name, type, base, folder, bookUrl: base + folder + 'data/phone_book.json' });
          }
          di++;
        }
        si++;
      }

      /* resolve books (bounded pool; cached mode touches zero upstreams) */
      const errors = [];
      let scanned = 0;
      const withBooks = await pooled(dbs, 10, async d => {
        const book = booksMode === 'cached' ? cachedBook(d.bookUrl) : await fetchedBook(d.bookUrl);
        if (book && book.error) { if (errors.length < 12) errors.push({ url: d.bookUrl, error: book.error }); return { d, book: null }; }
        if (!book) return { d, book: null };
        scanned++;
        return { d, book };
      });

      /* match entries: every whitespace-separated word must appear in
         "brand model file" — case-insensitive substring */
      const totalMatches = [];
      for (const { d, book } of withBooks) {
        if (!book || !Array.isArray(book)) continue;
        for (const brand of book) {
          if (!brand || !brand.name || !Array.isArray(brand.phones)) continue;
          for (const ph of brand.phones) {
            if (!ph || !ph.name) continue;
            const f = ph.file || ph.name;
            const files = Array.isArray(f) ? f : [f];
            for (const file of files) {
              const hay = `${brand.name} ${ph.name} ${file}`.toLowerCase();
              if (!words.every(w => hay.includes(w))) continue;
              let disp = ph.name;
              if (Array.isArray(ph.suffix)) {
                const sfx = ph.suffix[files.indexOf(file)] || '';
                if (sfx) disp = `${ph.name} ${sfx}`;
              }
              totalMatches.push({ reviewer: d.reviewer, db: d.type, rig: d.type === '5128' ? '5128' : d.type === 'Headphones' ? 'hp' : '711', brand: brand.name, model: ph.name, disp, file, bookUrl: d.bookUrl });
            }
          }
        }
      }

      /* channel data only for the returned page */
      const returning = wantData
        ? totalMatches.slice(0, limit)
        : totalMatches.slice(0, limit).map(m => {
            const { bookUrl, ...rest } = m;
            return rest;
          });
      const page = wantData ? returning : [];

      /* rebuild per-match txt urls from the match's reviewer db */
      const dbByUrl = new Map(dbs.map(d => [d.bookUrl + '|' + d.type, d]));
      for (const m of page) {
        const d = dbByUrl.get(m.bookUrl + '|' + m.db);
        if (!d) continue;
        const chans = {};
        for (const [label, sfx] of [['L', '%20L.txt'], ['R', '%20R.txt']]) {
          const tUrl = d.base + d.folder + 'data/' + encodeURIComponent(m.file) + sfx;
          let parsed;
          try { parsed = new URL(tUrl); } catch { continue; }
          if (!hostAllowed(parsed.hostname)) continue;
          const pts = await fetchedPoints(parsed.href, TTL_TXT);
          if (pts && pts.length) chans[label] = pts;
          else if (pts && pts.error && errors.length < 12) errors.push({ url: tUrl, error: pts.error });
        }
        if (!Object.keys(chans).length) {
          const tUrl = d.base + d.folder + 'data/' + encodeURIComponent(m.file) + '.txt';
          let parsed;
          try { parsed = new URL(tUrl); } catch { /* skip */ }
          if (parsed && hostAllowed(parsed.hostname)) {
            const pts = await fetchedPoints(parsed.href, TTL_TXT);
            if (pts && pts.length) chans.mono = pts;
          }
        }
        if (Object.keys(chans).length) m.channels = chans;
      }

      const payload = {
        query: name,
        books: booksMode,
        scanned,
        dbsTotal: dbs.length,
        matched: totalMatches.length,
        returned: returning.length,
        elapsedMs: Date.now() - t0,
        matches: returning,
        errors,
      };
      logApi(req.method, p, 200, ` "${name}" ${payload.returned}/${payload.matched} (${booksMode}, ${payload.elapsedMs}ms)`);
      return send(res, 200, JSON.stringify(payload), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    }

    if (p === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });

    if (p === '/robots.txt') {
      logApi(req.method, p, 200);
      return send(res, 200, robotsTxt(originFromReq(req)), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    }

    if (p === '/sitemap.xml') {
      logApi(req.method, p, 200);
      return send(res, 200, sitemapXml(originFromReq(req)), { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    }

    if (p === '/llms.txt') {
      logApi(req.method, p, 200);
      return send(res, 200, llmsTxt(originFromReq(req)), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    }

    /* static */
    let rel = decodeURIComponent(p);
    if (rel === '/') rel = '/index.html';
    const abs = path.normalize(path.join(PUB, rel));
    /* the separator matters: a plain startsWith(PUB) also admits sibling
       dirs sharing the "public" prefix (e.g. ../public-old/) */
    if (abs !== PUB && !abs.startsWith(PUB + path.sep)) return send(res, 403, 'forbidden', { 'Content-Type': 'text/plain' });
    /* the served index gets absolute canonical + social-card tags - only the
       server knows its own public URL; a missing index falls through to 404 */
    if (abs === path.join(PUB, 'index.html')) {
      const page = indexPage(originFromReq(req));
      if (page !== null)
        return send(res, 200, page, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    }
    let stat;
    try { stat = fs.statSync(abs); } catch { return send(res, 404, 'not found', { 'Content-Type': 'text/plain' }); }
    if (stat.isDirectory()) { return send(res, 404, 'not found', { 'Content-Type': 'text/plain' }); }
    const ext = path.extname(abs).toLowerCase();
    /* sw.js must revalidate every load or SW updates lag behind by the http cache */
    const noCache = ext === '.html' || (ext === '.js' && abs.endsWith('sw.js'));
    const cc = noCache ? 'no-cache' : 'public, max-age=3600';
    const body = fs.readFileSync(abs);
    send(res, 200, body, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cc });
  } catch (e) {
    console.error('[err]', e.message);
    /* full detail stays in the console log — the client copy redacts the
       server root so fs errors can't disclose local paths */
    send(res, 502, 'error: ' + String(e.message || 'request failed').replaceAll(__dirname, '.'), { 'Content-Type': 'text/plain' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`GRF Compare → http://localhost:${PORT}`);
});
