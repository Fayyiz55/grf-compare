/* i18n.js — English and Malay. The English text is the key, so code stays
   readable and a missing translation falls back to English. Placeholders look
   like {n}. test/i18n.test.mjs checks that every text has a translation. */

export const MS = {
  /* header, menus, library */
  '← Back to site': '← Kembali ke laman',
  'FR OVERLAY · ACROSS REVIEWERS · SQUIG.LINK DATA': 'BANDING GRAF · SEMUA PENGULAS · DATA SQUIG.LINK',
  'COPY URL': 'SALIN PAUTAN',
  'DARK': 'GELAP',
  'LIGHT': 'CERAH',
  'Toggle dark mode': 'Tukar mod gelap',
  'Browse category': 'Pilih kategori',
  'Reset': 'Set semula',
  'IEMS': 'IEM',
  'HEADPHONES': 'FON KEPALA',
  'EARBUDS': 'EARBUD',
  'HEADPHONE': 'FON KEPALA',
  'IEM': 'IEM',
  'EARBUD': 'EARBUD',
  'Drag to open or close the drawer': 'Seret untuk buka atau tutup laci',
  'MODELS': 'MODEL',
  'BRANDS': 'JENAMA',
  'REVIEWERS': 'PENGULAS',
  'Equipment category': 'Kategori peralatan',
  'REVIEWER DATABASES': 'PANGKALAN DATA PENGULAS',
  'TOGGLE 2+ DATABASES, THEN PICK CURVES BELOW.': 'HIDUPKAN 2+ PANGKALAN DATA, KEMUDIAN PILIH GRAF DI BAWAH.',
  'FEATURED FOUR': 'EMPAT PILIHAN',
  'FEATURED ×{n}': 'PILIHAN ×{n}',
  'CLEAR': 'KOSONGKAN',
  'LIBRARY': 'PUSTAKA',
  'SEARCH MODEL / BRAND…': 'CARI MODEL / JENAMA…',
  'MATCH MATRIX': 'MATRIKS PADANAN',
  '250+ MATCHES': '250+ PADANAN',
  '{n} SHOWN': '{n} DIPAPAR',
  '{n} MODELS': '{n} MODEL',
  'NO MATCHES.': 'TIADA PADANAN.',
  'NO MATCHES IN ENABLED DATABASES.': 'TIADA PADANAN DALAM PANGKALAN DATA YANG DIHIDUPKAN.',
  'NO {cat} DATABASE ENABLED — OPEN THE REVIEWERS TAB.': 'TIADA PANGKALAN DATA {cat} DIHIDUPKAN — BUKA TAB PENGULAS.',
  'TAP A BRAND TO OPEN, THEN “+” TO OVERLAY A CURVE.': 'TEKAN JENAMA UNTUK BUKA, KEMUDIAN “+” UNTUK TAMBAH GRAF.',
  'NOTHING HERE YET — ENABLE A DATABASE.': 'BELUM ADA APA-APA — HIDUPKAN PANGKALAN DATA.',
  'Overlay {model} from {reviewer}': 'Tambah {model} daripada {reviewer}',
  'OVERLAY {n}': 'TINDIH {n}',
  'Overlay one curve per reviewer — mixed-reviewer comparison': 'Tambah satu graf bagi setiap pengulas',

  /* graph */
  'GRAPH': 'GRAF',
  'REMOVE ALL': 'BUANG SEMUA',
  'Frequency response overlay': 'Graf respons frekuensi bertindih',
  'EQ filters on the graph': 'Penapis EQ pada graf',
  'PICK A CURVE FROM THE LIBRARY': 'PILIH GRAF DARIPADA PUSTAKA',
  '← LEFT': '← DI KIRI',
  '— OPEN THE DRAWER BELOW': '— BUKA LACI DI BAWAH',
  'TRY «MOONDROP VARIATIONS» ACROSS 3 REVIEWERS.': 'CUBA «MOONDROP VARIATIONS» DARIPADA 3 PENGULAS.',
  'NORMALIZE @': 'SELARAS @',
  'NORMALIZED @ {f}': 'DISELARAS @ {f}',
  'SMOOTH': 'LICINKAN',
  'Y RANGE ±': 'JULAT Y ±',
  'REFERENCE TARGETS:': 'SASARAN RUJUKAN:',
  'RIG': 'RIG',
  'ALL': 'SEMUA',
  'Filter curves by measurement rig': 'Tapis graf mengikut rig ukuran',
  'MEASURED ON: {rig}': 'DIUKUR PADA: {rig}',
  'HEADPHONE RIGS': 'RIG FON KEPALA',
  'MIXED RIGS': 'RIG BERCAMPUR',
  'SUB BASS': 'BASS DALAM', 'MID BASS': 'BASS TENGAH', 'LOWER MID': 'MID BAWAH', 'UPPER MID': 'MID ATAS',
  'PRESENCE': 'KEHADIRAN', 'MID TREBLE': 'TREBLE TENGAH', 'AIR': 'UDARA',
  'SUB': 'SUB', 'MID': 'BASS', 'LOW': 'MID', 'UP MID': 'MID+', 'PRES': 'PRES', 'TREB': 'TREB',

  /* active curves */
  'ACTIVE CURVES': 'GRAF AKTIF',
  'NONE — TAP ROWS IN THE LIBRARY TO ADD CURVES.': 'TIADA — TEKAN MODEL DALAM PUSTAKA UNTUK TAMBAH GRAF.',
  'REVIEWER': 'PENGULAS',
  'MODEL': 'MODEL',
  'TARGET': 'SASARAN',
  'Reference target': 'Sasaran rujukan',
  'Show / hide': 'Tunjuk / sembunyi',
  'Show / hide target': 'Tunjuk / sembunyi sasaran',
  'Remove': 'Buang',
  'Remove target': 'Buang sasaran',
  'CROSS-REVIEWER COMPARISON ≠ IDENTICAL RIGS — DIFFERENT COUPLERS & UNITS.': 'PERBANDINGAN ANTARA PENGULAS ≠ RIG YANG SAMA — PENGGANDING & UNIT BERBEZA.',
  'DATA: PUBLIC SQUIG.LINK PHONE BOOKS + MEASUREMENT TXT · AUTOEQ PROJECT': 'DATA: SENARAI & UKURAN AWAM SQUIG.LINK · PROJEK AUTOEQ',

  /* messages */
  'MAX 8 DATABASES — CLEAR ONE FIRST': 'MAKSIMUM 8 PANGKALAN DATA — TUTUP SATU DAHULU',
  'FAILED TO LOAD {db} — RETRY': '{db} GAGAL DIMUATKAN — CUBA LAGI',
  '{n} OVERLAID · {bad} FAILED': '{n} DITAMBAH · {bad} GAGAL',
  '{n} CURVES FROM {r} REVIEWERS': '{n} GRAF DARIPADA {r} PENGULAS',
  'MAX {n} CURVES': 'MAKSIMUM {n} GRAF',
  'NO MEASUREMENT FOR {model} @ {db}': 'TIADA UKURAN UNTUK {model} @ {db}',
  'SHARE URL COPIED — {n} CURVES': 'PAUTAN DISALIN — {n} GRAF',
  'URL UPDATED — COPY FROM ADDRESS BAR': 'PAUTAN DIKEMAS KINI — SALIN DARI BAR ALAMAT',
  'BOOT FAILED — CHECK CONNECTION & RELOAD': 'GAGAL DIMULAKAN — SEMAK SAMBUNGAN & MUAT SEMULA',

  /* equalizer */
  'EQUALIZER': 'PENYAMA (EQ)',
  'UNDO': 'UNDUR',
  'REDO': 'ULANG',
  'EQ ON': 'EQ HIDUP',
  'EQ OFF': 'EQ MATI',
  'ADD A CURVE TO THE GRAPH TO EQUALIZE IT.': 'TAMBAH GRAF DAHULU UNTUK GUNA EQ.',
  'EQUALIZE': 'EQ UNTUK',
  'TO SOUND LIKE': 'SUPAYA BERBUNYI SEPERTI',
  'FILTERS': 'PENAPIS',
  'UP TO': 'SEHINGGA',
  'TYPE': 'JENIS',
  'ADD FILTER': 'TAMBAH PENAPIS',
  'IMPORT': 'IMPORT',
  'COPY': 'SALIN',
  'DOWNLOAD': 'MUAT TURUN',
  'Export format': 'Format eksport',
  'PASTE AN EQ (EQUALIZER APO, AUTOEQ, POWERAMP, REW, WAVELET, SQUIG.LINK OR JSON)': 'TAMPAL EQ (EQUALIZER APO, AUTOEQ, POWERAMP, REW, WAVELET, SQUIG.LINK ATAU JSON)',
  'APPLY': 'GUNA',
  'CHOOSE FILE': 'PILIH FAIL',
  'PEAK': 'PUNCAK', 'LOW SHELF': 'RAK RENDAH', 'HIGH SHELF': 'RAK TINGGI',
  'LOW-PASS': 'LULUS RENDAH', 'HIGH-PASS': 'LULUS TINGGI', 'NOTCH': 'TAKUK',
  'Type, filter {i}': 'Jenis, penapis {i}',
  'Frequency in Hz, filter {i}': 'Frekuensi dalam Hz, penapis {i}',
  'Gain in dB, filter {i}': 'Gandaan dalam dB, penapis {i}',
  'Q, filter {i}': 'Q, penapis {i}',
  'Filter {i}': 'Penapis {i}',
  'Remove filter {i}': 'Buang penapis {i}',
  'Filter {i}, {type}. Arrow keys move it, Delete removes it': 'Penapis {i}, {type}. Kekunci anak panah untuk gerak, Delete untuk buang',
  '{f} hertz, {g} decibels': '{f} hertz, {g} desibel',
  'PREAMP {db} dB': 'PRA-AMP {db} dB',
  '{goal} ({rig} RIG)': '{goal} (RIG {rig})',
  'OFF TARGET BY {db} dB': 'TERSASAR {db} dB',
  'OFF TARGET BY {db} dB → {eq} dB WITH EQ': 'TERSASAR {db} dB → {eq} dB DENGAN EQ',
  'TARGET DID NOT LOAD — TRY AGAIN': 'SASARAN GAGAL DIMUATKAN — CUBA LAGI',
  'ALREADY MATCHES THIS TARGET': 'SUDAH SEPADAN DENGAN SASARAN INI',
  'AUTOEQ DONE — {n} FILTERS': 'AUTOEQ SIAP — {n} PENAPIS',
  'DIFFERENT RIGS — TREAT THIS EQ AS A ROUGH GUIDE': 'RIG BERBEZA — ANGGAP EQ INI PANDUAN KASAR SAHAJA',
  '{n} FILTERS IMPORTED': '{n} PENAPIS DIIMPORT',
  '{n} FILTERS IMPORTED · {bad} SKIPPED': '{n} PENAPIS DIIMPORT · {bad} DILANGKAU',
  'EQ COPIED': 'EQ DISALIN',
  'COPY BLOCKED BY THE BROWSER — USE DOWNLOAD': 'PELAYAR MENYEKAT SALINAN — GUNA MUAT TURUN',
  'FILE TOO LARGE FOR AN EQ': 'FAIL TERLALU BESAR UNTUK EQ',
  'NOT VALID JSON': 'JSON TIDAK SAH',
  'NO FILTERS FOUND IN THIS JSON': 'TIADA PENAPIS DALAM JSON INI',
  'NO USABLE FILTERS — PER-EAR EQ IS NOT SUPPORTED': 'TIADA PENAPIS BOLEH DIGUNA — EQ BERASINGAN KIRI/KANAN BELUM DISOKONG',
  'NOT AN EQ FILE — EXPECTED "FILTER 1: ON PK FC …" OR "GRAPHICEQ: …"': 'BUKAN FAIL EQ — PERLU "FILTER 1: ON PK FC …" ATAU "GRAPHICEQ: …"',
  'GRAPHICEQ LINE HAS TOO FEW BANDS': 'BARIS GRAPHICEQ TERLALU SEDIKIT JALUR',
  'THIS GRAPHICEQ IS FLAT — NOTHING TO IMPORT': 'GRAPHICEQ INI RATA — TIADA APA UNTUK DIIMPORT',

  /* listening */
  'PLAY': 'MAIN',
  'STOP': 'HENTI',
  'Sound to play': 'Bunyi untuk dimainkan',
  'PINK NOISE': 'HINGAR MERAH JAMBU',
  'YOUR FILE': 'FAIL ANDA',
  'OPEN AUDIO': 'BUKA AUDIO',
  'VOLUME': 'KEKUATAN',
  'Compare, matched in loudness': 'Banding, kekuatan bunyi disamakan',
  'ORIGINAL': 'ASAL',
  'BLIND TEST': 'UJIAN BUTA',
  'ROUNDS': 'PUSINGAN',
  'USE THE IEM YOU ARE EQUALIZING. BOTH SIDES PLAY EQUALLY LOUD.': 'GUNA IEM YANG ANDA EQ. KEDUA-DUANYA DIMAINKAN SAMA KUAT.',
  'Hear': 'Dengar',
  'HEAR 1': 'DENGAR 1', 'HEAR 2': 'DENGAR 2',
  'I PREFER 1': 'SAYA PILIH 1', 'I PREFER 2': 'SAYA PILIH 2',
  'QUIT TEST': 'KELUAR UJIAN',
  'ROUND {i} OF {n}': 'PUSINGAN {i} DARIPADA {n}',
  'THIS BROWSER COULD NOT START AUDIO': 'PELAYAR INI TIDAK DAPAT MEMULAKAN AUDIO',
  'THIS BROWSER CANNOT READ THAT AUDIO FILE': 'PELAYAR INI TIDAK DAPAT MEMBACA FAIL AUDIO ITU',
  'FILE TOO LARGE — 80 MB AT MOST': 'FAIL TERLALU BESAR — MAKSIMUM 80 MB',
  'TEST STOPPED BECAUSE THE EQ CHANGED.': 'UJIAN DIHENTIKAN KERANA EQ BERUBAH.',
  'YOU PICKED THE EQ {k} OF {n} TIMES.': 'ANDA MEMILIH EQ {k} DARIPADA {n} KALI.',
  'THAT IS UNLIKELY TO BE LUCK (P = {p}): YOU PREFER THE EQ.': 'INI BUKAN SEKADAR NASIB (P = {p}): ANDA LEBIH SUKA EQ.',
  'THAT IS UNLIKELY TO BE LUCK (P = {p}): YOU PREFER THE ORIGINAL.': 'INI BUKAN SEKADAR NASIB (P = {p}): ANDA LEBIH SUKA YANG ASAL.',
  'GUESSING COULD GIVE THE SAME RESULT (P = {p}), SO THIS SHOWS NO CLEAR PREFERENCE.': 'MENEKA PUN BOLEH DAPAT KEPUTUSAN SAMA (P = {p}), JADI TIADA PILIHAN YANG JELAS.',

  /* USB dongles */
  'CONNECT DONGLE': 'SAMBUNG DONGLE',
  'DISCONNECT': 'PUTUSKAN',
  'Preset on the dongle': 'Praset pada dongle',
  'WRITE EQ TO DONGLE': 'TULIS EQ KE DONGLE',
  'TAP AGAIN TO WRITE': 'TEKAN SEKALI LAGI UNTUK TULIS',
  'FIT TO DONGLE': 'SESUAIKAN DENGAN DONGLE',
  'LOAD FROM DONGLE': 'MUAT DARIPADA DONGLE',
  'RESTORE OLD EQ': 'PULIHKAN EQ LAMA',
  'WORKING…': 'SEDANG BERJALAN…',
  'SAVES THIS EQ INSIDE A USB DONGLE OR DSP CABLE, SO IT WORKS IN EVERY APP.': 'SIMPAN EQ INI DALAM DONGLE USB ATAU KABEL DSP, SUPAYA BERFUNGSI DALAM SEMUA APLIKASI.',
  'TO WRITE EQ TO A USB DONGLE, OPEN THIS PAGE IN CHROME OR EDGE ON A COMPUTER.': 'UNTUK TULIS EQ KE DONGLE USB, BUKA HALAMAN INI DALAM CHROME ATAU EDGE DI KOMPUTER.',
  'TO WRITE EQ TO A USB DONGLE, OPEN THIS PAGE OVER HTTPS.': 'UNTUK TULIS EQ KE DONGLE USB, BUKA HALAMAN INI MELALUI HTTPS.',
  '{n} FILTERS, {lo} TO +{hi} dB': '{n} PENAPIS, {lo} HINGGA +{hi} dB',
  'COULD NOT OPEN THE DONGLE. CLOSE OTHER APPS THAT USE IT, THEN TRY AGAIN.': 'DONGLE GAGAL DIBUKA. TUTUP APLIKASI LAIN YANG MENGGUNAKANNYA, KEMUDIAN CUBA LAGI.',
  'CONNECTED, BUT THE EQ ON IT COULD NOT BE READ. WRITING IS A GUESS.': 'BERSAMBUNG, TETAPI EQ DI DALAMNYA GAGAL DIBACA. TULISAN BELUM TENTU MENJADI.',
  'THIS MODEL IS NOT IN THE KNOWN LIST. WRITING IS A GUESS.': 'MODEL INI TIADA DALAM SENARAI DIKENALI. TULISAN BELUM TENTU MENJADI.',
  'SAVED. THE DONGLE IS RESTARTING. CONNECT IT AGAIN TO CHECK.': 'DISIMPAN. DONGLE SEDANG DIMULAKAN SEMULA. SAMBUNG SEKALI LAGI UNTUK SEMAK.',
  'SENT. THIS DONGLE CANNOT BE READ BACK, SO CHECK IT BY EAR.': 'DIHANTAR. DONGLE INI TIDAK BOLEH DIBACA SEMULA, JADI SEMAK DENGAN TELINGA.',
  'SAVED ON THE DONGLE AND CHECKED.': 'DISIMPAN DALAM DONGLE DAN DISEMAK.',
  'THE DONGLE REPORTS A DIFFERENT EQ THAN WAS SENT. TRY AGAIN, OR RESTORE THE OLD ONE.': 'EQ DALAM DONGLE BERBEZA DARIPADA YANG DIHANTAR. CUBA LAGI, ATAU PULIHKAN YANG LAMA.',
  'SENT, BUT IT COULD NOT BE READ BACK. CHECK IT BY EAR.': 'DIHANTAR, TETAPI GAGAL DIBACA SEMULA. SEMAK DENGAN TELINGA.',
  'THE DONGLE STOPPED ANSWERING. UNPLUG IT, PLUG IT IN AND CONNECT AGAIN.': 'DONGLE TIDAK MENJAWAB. CABUT, PASANG SEMULA DAN SAMBUNG SEKALI LAGI.',
  'MAKE AN EQ ABOVE FIRST, OR LOAD THE ONE ON THE DONGLE.': 'BUAT EQ DI ATAS DAHULU, ATAU MUAT EQ DARIPADA DONGLE.',
  'THIS EQ NEEDS MORE THAN THE DONGLE CAN STORE. FIT IT FIRST.': 'EQ INI MELEBIHI KEUPAYAAN DONGLE. SESUAIKAN DAHULU.',
  'THE DONGLE ALREADY HAS THIS EQ.': 'DONGLE SUDAH ADA EQ INI.',
  'THIS DONGLE TAKES NO PREAMP FROM HERE. IF LOUD PARTS DISTORT, LOWER THE GAINS.': 'DONGLE INI TIDAK MENERIMA PRA-AMP DARI SINI. JIKA BUNYI PECAH, KURANGKAN GANDAAN.',
  'THE EQ ON THE DONGLE IS FLAT': 'EQ DALAM DONGLE RATA',
  '{n} FILTERS LOADED FROM THE DONGLE': '{n} PENAPIS DIMUAT DARIPADA DONGLE',
  'FITTED TO {n} FILTERS, WITHIN {db} dB. UNDO BRINGS THE OLD EQ BACK.': 'DISESUAIKAN KEPADA {n} PENAPIS, BEZA DALAM {db} dB. TEKAN UNDUR UNTUK EQ LAMA.',
  'THE DONGLE WAS UNPLUGGED.': 'DONGLE TELAH DICABUT.',

  /* match and rank */
  'MATCH & RANK': 'PADANAN & KEDUDUKAN',
  'COMPARE TO': 'BANDING DENGAN',
  'ADD A CURVE TO SEE HOW CLOSE IT IS.': 'TAMBAH GRAF UNTUK LIHAT SEJAUH MANA IA SEPADAN.',
  'OFF BY {db} dB': 'BEZA {db} dB',
  'HARMAN PREFERENCE {s}': 'ANGGARAN KEGEMARAN HARMAN {s}',
  'DIFFERENT RIG — ROUGH GUIDE ONLY': 'RIG BERBEZA — PANDUAN KASAR SAHAJA',
  'Match {s} out of 100': 'Padanan {s} daripada 100',
  'Match {s} out of 100, {eq} with EQ': 'Padanan {s} daripada 100, {eq} dengan EQ',
  'FIND THE CLOSEST MODELS': 'CARI MODEL PALING HAMPIR',
  'ALL BRANDS, OR TYPE ONE…': 'SEMUA JENAMA, ATAU TAIP SATU…',
  'CHECK UP TO': 'SEMAK SEHINGGA',
  'RANK': 'SUSUN',
  'SEARCHES THE REVIEWER DATABASES YOU HAVE ENABLED.': 'MENCARI DALAM PANGKALAN DATA PENGULAS YANG ANDA HIDUPKAN.',
  'DOWNLOAD CSV': 'MUAT TURUN CSV',
  'NO MODELS MATCH THIS FILTER.': 'TIADA MODEL SEPADAN DENGAN TAPISAN INI.',
  'NO {rig} DATABASE IS ENABLED.': 'TIADA PANGKALAN DATA {rig} DIHIDUPKAN.',
  'MEASURING {i} / {n}…': 'MENGUKUR {i} / {n}…',
  'STOPPED': 'DIHENTIKAN',
  '{n} OF {all} MODELS SCORED': '{n} DARIPADA {all} MODEL DINILAI',
  '{n} HAD NO DATA': '{n} TIADA DATA',
  'RAISE THE LIMIT OR ADD A FILTER TO COVER MORE': 'NAIKKAN HAD ATAU TAMBAH TAPISAN UNTUK LIPUTAN LEBIH LUAS',
};

export const translate = (lang, en, vars = {}) =>
  ((lang === 'ms' && MS[en]) || en).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

let lang = 'en';
export const getLang = () => lang;
export const t = (en, vars) => translate(lang, en, vars);

/* ---------------- fixed text in index.html ---------------- */
const ATTRS = ['placeholder', 'title', 'aria-label'];
const squash = s => s.replace(/\s+/g, ' ').trim();
const fixed = []; // {key, get, set}

function collect() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const key = squash(n.data);
    if (!(key in MS)) continue;
    const [, before, after] = n.data.match(/^(\s*)[^]*?(\s*)$/);
    /* code replaces the whole text of a button, so follow the element where it can */
    const node = n.parentNode.childNodes.length === 1 ? n.parentNode : n;
    fixed.push({ key, get: () => node.textContent, set: s => { node.textContent = before + s + after; } });
  }
  for (const a of ATTRS) {
    for (const n of document.querySelectorAll(`body [${a}]`)) {
      const key = squash(n.getAttribute(a));
      if (key in MS) fixed.push({ key, get: () => n.getAttribute(a), set: s => n.setAttribute(a, s) });
    }
  }
}
function paint() {
  document.documentElement.lang = lang;
  /* leave text alone once the app has written something else there */
  for (const f of fixed) if ([f.key, MS[f.key]].includes(squash(f.get()))) f.set(t(f.key));
  /* the button names the language it switches to */
  const b = document.querySelector('#btn-lang');
  b.textContent = lang === 'ms' ? 'EN' : 'BM';
  b.setAttribute('aria-label', lang === 'ms' ? 'Switch to English' : 'Tukar ke Bahasa Melayu');
  b.lang = lang === 'ms' ? 'en' : 'ms';
}

/* ?lang=ms|en (used by links from the site) wins and is remembered, then the
   last choice, then the browser's language */
export function initI18n(onChange) {
  const url = new URL(location.href), ask = url.searchParams.get('lang');
  let saved = null;
  try { saved = localStorage.getItem('sq-lang'); } catch {}
  const known = l => l === 'ms' || l === 'en';
  const set = l => { lang = l; try { localStorage.setItem('sq-lang', l); } catch {} };
  if (ask != null) { // used once, so a reload keeps a later choice
    url.searchParams.delete('lang');
    history.replaceState(history.state, '', url);
  }
  if (known(ask)) set(ask);
  else lang = known(saved) ? saved : /^ms\b/i.test(navigator.language || '') ? 'ms' : 'en';
  collect();
  paint();
  document.querySelector('#btn-lang').addEventListener('click', () => {
    set(lang === 'ms' ? 'en' : 'ms');
    paint();
    onChange();
  });
}
