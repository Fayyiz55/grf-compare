# GRF Compare

One centralized web app to compare IEM, headphone and earbud frequency-response graphs — from ALL squig.link reviewers, on ONE chart.

No single reviewer owns every measurement rig, so each one publishes different gear. GRF Compare pulls every reviewer's published measurements into one searchable library and overlays them together: compare "IEM-X measured only by reviewer A" against "IEM-Y measured only by reviewer B" — one graph, no tab juggling.

## Run

Only requirement: [Node.js](https://nodejs.org) 18+ — run **≥ 22.23.4** (the [Oct 2026 security releases](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) patch high-severity runtime CVEs — Brotli decoder RCE, TLS hostname bypass, dns NUL truncation). No `npm install` — zero dependencies. It really is just:

```bash
# 1. get the code
git clone https://github.com/Fayyiz55/grf-compare.git
cd grf-compare

# 2. start the server
node server.js
```

Then open **http://localhost:3020** in your browser — done.

On the same Wi-Fi, your phone can open it too: `http://<your-pc-ip>:3020` (find the IP with `ipconfig` on Windows or `hostname -I` on Linux). The page is installable as a PWA from your browser menu and works offline. `cache/` holds proxied data and is safe to delete.

## Run with Podman (recommended for always-on deployment)

Runs rootless — no daemon as root, cache persists in a named volume, and a
systemd user unit (Quadlet) restarts it on failure and at boot.

```bash
# 1. build the image (only server.js + public/ go in — ~60 MB)
podman build -t localhost/grf-compare:latest .

# 2. install the systemd user service
mkdir -p ~/.config/containers/systemd
cp quadlet/grf-compare.container ~/.config/containers/systemd/
systemctl --user daemon-reload
systemctl --user start grf-compare.service   # also starts at boot (needs loginctl enable-linger once)

# 3. verify
curl http://localhost:3020/healthz           # → ok
```

Stamped URLs come from the request Host, but only local/private hosts are
reflected (localhost, LAN IPs). Serving a public domain? Pin it so Host-header
spoofs can't poison canonical/og/sitemap URLs:

```ini
# in ~/.config/containers/systemd/grf-compare.container
Environment=SITE_ORIGIN=https://grf.example.com
```

then `systemctl --user daemon-reload && systemctl --user restart grf-compare.service`.

### Inside another site

The page uses relative URLs, so a reverse proxy can mount it under a path. Strip
the prefix, pin the full address, and set `HOME_URL` to show a link back:

```bash
SITE_ORIGIN=https://example.com/grf HOME_URL=/ node server.js
```

## Features

- Toggle multiple reviewer databases at once (124 squig sites supported)
- One searchable library across every enabled database
- **Match Matrix**: which reviewers measured each model — `OVERLAY n` draws one curve per reviewer
- **About 3,300 more models from [AutoEq](https://github.com/jaakkopasanen/AutoEq)**: oratory1990, RTINGS.com, Innerfidelity, Headphone.com Legacy, HypetheSonics and Kuulokenurkka, listed beside the squig.link reviewers
- **English and Malay**: switch with the BM / EN button, or link to a language with `?lang=ms` or `?lang=en`
- Rig filter (711 / 5128) + multi-select reference targets (Harman IE 2019, JM-1 DF, …)
- squig.link-style SVG chart: normalization for fair rig comparison, smoothing, ±dB zoom, crosshair inspector
- **Equalizer**: AutoEQ any curve toward a reference target or another model on the graph, then fine-tune by dragging the numbered points (or focus one and use the arrow keys); undo/redo included
- **EQ import / export**: Equalizer APO, Peace, Poweramp, AutoEq, REW, Wavelet / JamesDSP GraphicEQ, squig.link and JSON in; Equalizer APO / Poweramp, GraphicEQ and squig.link out, with a pre-amp that prevents clipping
- **Match & rank**: a 0–100 match score per curve, a band-by-band difference, and the Harman preference estimate where it is valid (711 IEMs against Harman IE 2019, headphones against the Harman target); then rank the enabled databases by closeness to a target or to another model, with CSV download
- **Listen**: play pink noise or your own file through the EQ, switch between EQ and original at matched loudness, or run a blind test
- **Write EQ to USB dongles**: save an EQ inside a USB dongle or DSP cable from FiiO, JadeAudio, Moondrop, Tanchjim, Kiwi Ears, CrinEar, Fosi, Topping and others, load the EQ that is on it, refit an EQ that is too big for it, and restore the old one
- Share URLs (including EQ), navy and cream colour modes, persistent settings

### USB dongles

Works in Chrome or Edge on a computer, over HTTPS or on `localhost`. Safari, Firefox, iPhones and iPads don't allow web pages to use USB devices. After each write the dongle is read again and compared, where it supports reading. What was on it before the first write is kept in the browser for the restore button.

The protocols are the unmodified USB files of [devicePEQ](https://github.com/jeromeof/devicePEQ) in `public/devicepeq/`. Bluetooth, network and serial devices such as the JDS Labs Element IV are not included.

## Data

Proxied and cached straight from squig.link: site list → catalog → L/R channel files → one normalized grid, fair across rigs.

AutoEq measurements come from its GitHub repository. `public/autoeq.json` holds only the model names and the exact AutoEq version they belong to; each curve is fetched when you open it. Older in-ear data measured on a HEAD acoustics HMS II.3 is marked `HMS`, because it does not line up with 711 or 5128 targets. To pick up new AutoEq models:

```bash
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/jaakkopasanen/AutoEq /tmp/AutoEq
node scripts/build-autoeq-index.mjs /tmp/AutoEq
```

Interface texts live in `public/i18n.js`, with the English text as the key. `test/i18n.test.mjs` fails when a text has no Malay translation.

### HTTP API

Grab the underlying data yourself — everything the app shows is available as JSON:

```bash
# reviewer/database index — 124 reviewers, their db folders and rigs
curl http://localhost:3020/api/sites

# raw proxy for any squig-ecosystem URL (whitelisted, disk-cached, CORS *)
curl "http://localhost:3020/api/fetch?u=$(python3 -m urllib.parse \
  <<< 'https://hbb.squig.link/data/Moondrop Variations R.txt' \
  | python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.stdin.read().strip(),safe=""))')"

# aggregate: one model, EVERY reviewer — scans all 149 catalogs
curl "http://localhost:3020/api/model?name=Moondrop Variations"
```

`/api/model` returns per match: reviewer, rig, brand/model/display name, the measurement file, and `channels.L`/`channels.R` as `[[freq, dB], …]` pairs. Options: `&data=0` metadata only (instant), `&limit=n` (default 40, max 200), `&types=IEMs,Headphones` filter, `&books=cached` to scan only already-cached catalogs (zero upstream, deterministic). The first full scan warms the disk cache (~30 s); afterwards it's memory-speed.

## Discovery (SEO)

`server.js` serves the discovery layer with absolute URLs derived from the request host — or from `SITE_ORIGIN` when you pin it (behind a TLS-terminating proxy set e.g. `SITE_ORIGIN=https://grf.example.com`):

- `/robots.txt` — allows all crawling, keeps the unbounded `/api/fetch` proxy out of crawls, references the sitemap
- `/sitemap.xml` — the app URL
- `/llms.txt` — site summary + API docs for AI crawlers
- canonical + `og:` / `twitter:` card tags are stamped into the served HTML at request time; the 1200×630 social image is generated by `node scripts/gen-icons.mjs`

Manual step per deployment: verify the site in Google Search Console and submit `<origin>/sitemap.xml`.

## Tests

```bash
node test/fr-core.test.mjs && node test/eq-core.test.mjs && node test/score-core.test.mjs && node test/i18n.test.mjs && node test/dongle.test.mjs && node test/icons.test.mjs && node test/server.smoke.mjs
```

## Credits

The filter formulas, EQ file formats and the first stage of AutoEQ are adapted from [IEMunity](https://github.com/getnotroll-hub/iemunity) (MIT; notice kept in `public/eq-core.js`). Dongle protocols and the dongle recordings in `test/dongles/` come from [devicePEQ](https://github.com/jeromeof/devicePEQ) by Jerome O'Flaherty (licence in `public/devicepeq/LICENSE.txt`). The extra headphone measurements are collected by [AutoEq](https://github.com/jaakkopasanen/AutoEq) (MIT, © 2018-2022 Jaakko Pasanen). Measurements belong to the reviewers who published them.
