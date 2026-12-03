// Membangun seluruh aset gambar README dalam satu jalan: siaran stadion,
// empat judul section, susunan pemain, empat baris hasil pertandingan,
// statistik penguasaan bola, dan running text penutup.
//
// Disatukan supaya data GitHub cukup diambil sekali, dan supaya seluruh
// halaman dijamin memakai palet dan grafis siaran yang sama.

import { createHash } from "node:crypto";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  THEMES,
  SANS,
  MONO,
  api,
  escapeXml,
  mulberry32,
  pitch,
  shadowDef,
  textWidth,
  wrapText,
} from "./lib/broadcast.mjs";
import { BENCH, FORMATION, LINEUP, PROFILE, PROJECTS, SECTIONS, TICKER } from "./projects.mjs";

const USER = process.env.STATS_USER ?? "SonnyRilman";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TOP_LANGS = 6;
const SHIRT = 7;

/* ---------------------------------------------------------------- data --- */

// Pesan commit terbaru dari beberapa repo yang terakhir dimainkan, untuk
// komentar langsung di running text. Hanya baris pertama tiap pesan.
async function fetchCommentary(repos) {
  const lines = [];
  for (const repo of repos) {
    try {
      const commits = await api(`/repos/${USER}/${repo.name}/commits?per_page=5`, USER);
      for (const commit of commits) {
        lines.push({ repo: repo.name, date: commit.commit.author.date, message: commit.commit.message.split("\n")[0] });
      }
    } catch (error) {
      console.warn(`  ! komentar ${repo.name} dilewati: ${error.message}`);
    }
  }
  return lines.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
}

// Kalender kontribusi diambil dari halaman publiknya, bukan GraphQL: GraphQL
// butuh token bahkan untuk data publik, sedangkan build lokal berjalan tanpa
// token. Jumlah per hari ada di tooltip yang menunjuk sel lewat atribut `for`.
async function fetchCalendar() {
  const res = await fetch(`https://github.com/users/${USER}/contributions`, {
    headers: { "User-Agent": `${USER}-profile` },
  });
  if (!res.ok) throw new Error(`Gagal mengambil kalender kontribusi: ${res.status}`);
  const html = await res.text();

  const counts = new Map();
  for (const [, id, label] of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const match = /^([\d,]+) contribution/.exec(label);
    counts.set(id, match ? Number(match[1].replace(/,/g, "")) : 0);
  }

  const days = [];
  for (const [tag] of html.matchAll(/<td[^>]*ContributionCalendar-day[^>]*>/g)) {
    const date = /data-date="([^"]+)"/.exec(tag)?.[1];
    const id = /id="([^"]+)"/.exec(tag)?.[1];
    const level = Number(/data-level="(\d)"/.exec(tag)?.[1] ?? 0);
    if (date) days.push({ date, level, count: counts.get(id) ?? (level > 0 ? 1 : 0) });
  }
  if (days.length === 0) throw new Error("Kalender kontribusi kosong — format halamannya mungkin berubah");
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

async function collect() {
  const profile = await api(`/users/${USER}`, USER);
  const repos = [];
  for (let page = 1; page <= 5; page += 1) {
    const batch = await api(`/users/${USER}/repos?per_page=100&type=owner&page=${page}`, USER);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const owned = repos.filter((repo) => !repo.fork && !repo.archived);

  // Byte per bahasa lebih jujur daripada field `language`, yang hanya menyimpan
  // satu bahasa dominan per repositori.
  const bytes = new Map();
  for (const repo of owned) {
    try {
      const languages = await api(`/repos/${USER}/${repo.name}/languages`, USER);
      for (const [name, size] of Object.entries(languages)) {
        bytes.set(name, (bytes.get(name) ?? 0) + size);
      }
    } catch (error) {
      console.warn(`  ! lewati bahasa ${repo.name}: ${error.message}`);
    }
  }

  const total = [...bytes.values()].reduce((sum, size) => sum + size, 0);
  const languages = [...bytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_LANGS)
    .map(([name, size]) => ({ name, share: total > 0 ? (size / total) * 100 : 0 }));

  // Avatar ditanam sebagai data URI: SVG di README dilayani lewat proxy gambar
  // GitHub, yang memblokir permintaan keluar, jadi rujukan URL akan kosong.
  const res = await fetch(`https://avatars.githubusercontent.com/${USER}?s=260`, {
    headers: { "User-Agent": `${USER}-profile` },
  });
  if (!res.ok) throw new Error(`Gagal mengambil avatar: ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  const avatar = `data:${res.headers.get("content-type") ?? "image/png"};base64,${buffer.toString("base64")}`;

  // Tanggal laga terakhir diambil dari push terakhir ke repo lain, bukan dari
  // tanggal build: repo profil ini sendiri di-commit tiap hari oleh workflow,
  // dan tanggal build akan membuat aset berubah setiap hari tanpa alasan.
  const played = owned
    .filter((repo) => repo.name !== USER)
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
  const slim = (repo) => ({
    name: repo.name,
    url: repo.html_url,
    description: repo.description,
    language: repo.language,
    pushedAt: repo.pushed_at,
    createdAt: repo.created_at,
  });
  const oldest = [...played].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  const newest = [...played].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  return {
    repoCount: owned.length,
    languages,
    avatar,
    languageCount: bytes.size,
    followers: profile.followers,
    debut: new Date(profile.created_at).getUTCFullYear(),
    lastPush: played[0]?.pushed_at,
    recent: played.slice(0, 5).map(slim),
    oldest: oldest ? slim(oldest) : null,
    signing: newest ? slim(newest) : null,
    commentary: await fetchCommentary(played.slice(0, 3)),
    calendar: await fetchCalendar(),
  };
}

// Tanpa token, API GitHub hanya memberi 60 permintaan per jam — kurang dari
// dua kali build. ART_CACHE menyimpan hasil pengambilan ke berkas supaya
// tampilan bisa diutak-atik berulang kali di lokal; workflow tidak memakainya.
async function load() {
  const cache = process.env.ART_CACHE;
  if (cache) {
    try {
      return JSON.parse(await readFile(cache, "utf8"));
    } catch {
      // belum ada cache: ambil dari API lalu simpan di bawah
    }
  }
  const data = await collect();
  if (cache) await writeFile(cache, JSON.stringify(data), "utf8");
  return data;
}

function formatDate(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/* ------------------------------------------------------------- stadion --- */

function floodlight(x, t) {
  const lamps = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      lamps.push(`<rect x="${x - 45 + col * 15}" y="${44 + row * 11}" width="11" height="7" rx="1.5" fill="#FFFFFF"/>`);
    }
  }
  return `<g>
    <ellipse cx="${x}" cy="60" rx="190" ry="130" fill="url(#glow)" opacity="${t.glow}"/>
    <polygon points="${x - 50},78 ${x + 50},78 ${x + 330},345 ${x - 330},345" fill="url(#beam)" opacity="${t.glow}"/>
    <rect x="${x - 3}" y="80" width="6" height="110" fill="#0B0B0B" opacity="0.85"/>
    <rect x="${x - 52}" y="38" width="104" height="42" rx="3" fill="#0B0B0B"/>
    ${lamps.join("\n    ")}
  </g>`;
}

// Huruf 5×7 untuk tulisan dari kursi tribun: tiap angka 1 adalah satu kursi
// yang berwarna beda. Hanya huruf yang benar-benar dipakai yang didefinisikan.
const GLYPHS = {
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  N: ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  " ": ["0", "0", "0", "0", "0", "0", "0"],
};
const SEAT = 8;

function seatLetters(text, x0, y0, color) {
  const seats = [];
  let col = 0;
  for (const ch of text) {
    GLYPHS[ch].forEach((row, r) =>
      [...row].forEach((bit, c) => {
        if (bit === "1") seats.push(`<rect x="${x0 + (col + c) * SEAT}" y="${y0 + r * SEAT}" width="6" height="6" rx="1"/>`);
      }),
    );
    col += 6;
  }
  return `<g fill="${color}" fill-opacity="0.92">${seats.join("")}</g>`;
}

// Hujan berulang tanpa sambungan: dua salinan yang sama ditumpuk tepat satu
// layar di atas, lalu keduanya digeser satu layar penuh. Kemiringan tiap tetes
// mengikuti arah geserannya, jadi gerakannya terlihat seperti hujan diterpa angin.
function rain(W, H, t) {
  const drift = 60;
  const random = mulberry32(4242);
  const drops = Array.from({ length: 110 }, () => {
    const x = random() * (W + drift);
    const y = random() * H;
    const len = 12 + random() * 14;
    return `<line x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x - (len * drift) / H).toFixed(1)}" y2="${(y + len).toFixed(0)}"/>`;
  }).join("");

  return `<g stroke="${t.rain}" stroke-opacity="${t.rainOpacity}" stroke-width="1.3" stroke-linecap="round">
      <g>
        <g>${drops}</g>
        <g transform="translate(${drift} ${-H})">${drops}</g>
        <animateTransform attributeName="transform" type="translate" from="0 0" to="${-drift} ${H}" dur="0.8s" repeatCount="indefinite"/>
      </g>
    </g>`;
}

// Setiap putaran, papan skor menunjukkan skor lama di paruh pertama lalu
// berganti ke skor sekarang tepat saat banner GOL meluncur lewat.
const GOAL_CYCLE = 9;

function goalBanner(W, cycle, t) {
  const keyTimes = "0;0.5;0.53;0.7;0.74;1";
  return `<g opacity="0">
    <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="${keyTimes}" dur="${cycle}s" repeatCount="indefinite"/>
    <g>
      <animateTransform attributeName="transform" type="translate" values="-120 0;-120 0;0 0;0 0;120 0;120 0" keyTimes="${keyTimes}" dur="${cycle}s" repeatCount="indefinite"/>
      <polygon points="${W / 2 - 300},196 ${W / 2 + 320},196 ${W / 2 + 300},290 ${W / 2 - 320},290" fill="${t.red}" filter="url(#shadow)"/>
      <polygon points="${W / 2 - 300},196 ${W / 2 + 320},196 ${W / 2 + 316},206 ${W / 2 - 302},206" fill="${t.gold}"/>
      <text x="${W / 2}" y="266" text-anchor="middle" font-family="${SANS}" font-size="64" font-weight="bold" font-style="italic" letter-spacing="6" fill="#FFFFFF">GOOOL!</text>
    </g>
  </g>`;
}

// Bendera suporter merah bernomor 7 di tribun bawah. Sengaja bukan belang
// mendatar merah-putih-hitam: susunan itu persis bendera negara. Tiap bendera berkibar
// dengan tempo sedikit berbeda supaya tribunnya tidak bergerak serempak.
function flags() {
  const spots = [96, 238, 402, 548, 676, 812, 958, 1110];
  return spots
    .map((x, i) => {
      const y = 262 + (i % 3) * 7;
      const dur = (1.6 + (i % 4) * 0.25).toFixed(2);
      return `<g transform="translate(${x} ${y})">
      <rect x="-1" y="0" width="2" height="44" fill="#1A1A1A"/>
      <g>
        <rect x="1" y="1" width="34" height="23" fill="#DA291C"/>
        <rect x="1" y="1" width="6" height="23" fill="#111111"/>
        <text x="21" y="20" text-anchor="middle" font-family="${SANS}" font-size="18" font-weight="bold" font-style="italic" fill="#FFFFFF">${SHIRT}</text>
        <animateTransform attributeName="transform" type="skewY" values="0;-9;0;7;0" dur="${dur}s" repeatCount="indefinite"/>
      </g>
    </g>`;
    })
    .join("\n    ");
}

// Flare merah: cahaya yang berdenyut, ditambah asap tipis yang naik lalu
// memudar. Ditaruh di luar area strip nama supaya tidak menutupi teks.
function flares() {
  return [
    { x: 1000, delay: 0 },
    { x: 1150, delay: 1.1 },
  ]
    .map(({ x, delay }) => `<g>
      <circle cx="${x}" cy="300" r="34" fill="url(#flare)">
        <animate attributeName="r" values="30;40;28;36;30" dur="0.9s" begin="${delay}s" repeatCount="indefinite"/>
      </circle>
      <ellipse cx="${x}" cy="270" rx="40" ry="26" fill="#B9B2B0" opacity="0">
        <animate attributeName="cy" values="290;200" dur="3.2s" begin="${delay}s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values="0;0.28;0" dur="3.2s" begin="${delay}s" repeatCount="indefinite"/>
        <animate attributeName="rx" values="24;70" dur="3.2s" begin="${delay}s" repeatCount="indefinite"/>
      </ellipse>
    </g>`)
    .join("\n    ");
}

function renderHero({ repoCount, avatar, lastPush }, t) {
  const W = 1200;
  const H = 500;

  // Pita rumput melebar ke arah kamera — itu saja sudah cukup memberi kesan
  // perspektif kamera utama tanpa perlu menggambar lapangan miring.
  const bands = [];
  let y = 344;
  for (let i = 0; y < H; i += 1) {
    const h = 9 + i * 4;
    bands.push(`<rect x="0" y="${y}" width="${W}" height="${h}" fill="${i % 2 ? t.pitchA : t.pitchB}"/>`);
    y += h;
  }

  // Tribun atas dibiarkan kosong supaya kursinya bisa membentuk nama; penonton
  // hanya di tribun bawah. Titiknya acak dengan seed tetap, supaya bentuknya
  // tidak berubah tiap build dan diff-nya tetap bersih.
  const random = mulberry32(7007);
  const heads = [];
  for (let i = 0; i < 120; i += 1) {
    const hx = random() * W;
    const hy = 284 + random() * 42;
    heads.push(`<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="${(1.6 + random() * 1.6).toFixed(1)}"/>`);
  }

  const led = Array.from({ length: 6 }, (_, i) =>
    `<text x="${100 + i * 200}" y="341" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="bold" letter-spacing="3" fill="${t.red}">SONNY RILMAN</text>`,
  ).join("\n    ");

  const banner = "SONNY RILMAN";
  const bannerW = (banner.length * 6 - 1) * SEAT;
  const bannerX = Math.round((W - bannerW) / 2 / SEAT) * SEAT;

  const lower = { x: 40, y: 344 };
  const score = `${repoCount} - 0`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Siaran langsung: Sonny Rilman, nomor ${SHIRT}, fullstack developer">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.skyTop}"/>
      <stop offset="1" stop-color="${t.skyBottom}"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.9"/>
      <stop offset="0.25" stop-color="#FFF6D6" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFF6D6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="stand" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.standTop}"/>
      <stop offset="1" stop-color="${t.standBottom}"/>
    </linearGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.45" r="0.75">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="${Number(t.shadeOpacity) * 0.9}"/>
    </radialGradient>
    <radialGradient id="flare">
      <stop offset="0" stop-color="#FFE2B0" stop-opacity="0.95"/>
      <stop offset="0.25" stop-color="#FF4A2A" stop-opacity="0.8"/>
      <stop offset="1" stop-color="#DA291C" stop-opacity="0"/>
    </radialGradient>
    <pattern id="seats" x="0" y="196" width="${SEAT}" height="${SEAT}" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" rx="1" fill="#000000" fill-opacity="0.3"/>
    </pattern>
    <clipPath id="frame"><rect width="${W}" height="${H}" rx="14"/></clipPath>
    <clipPath id="photo"><rect x="${lower.x}" y="${lower.y}" width="126" height="126"/></clipPath>
    ${shadowDef(t)}
  </defs>

  <g clip-path="url(#frame)">
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    ${floodlight(584, t)}
    ${floodlight(840, t)}

    <rect x="0" y="176" width="${W}" height="12" fill="#0A0A0A"/>
    <rect x="0" y="188" width="${W}" height="142" fill="url(#stand)"/>
    <rect x="0" y="188" width="${W}" height="76" fill="url(#seats)"/>
    ${seatLetters(banner, bannerX, 196, t.seatLetter)}
    <g fill="${t.crowd}" opacity="0.45">
    ${heads.join("")}
    </g>
    <rect x="0" y="264" width="${W}" height="16" fill="#0A0A0A" opacity="0.85"/>
    <g stroke="#000000" stroke-opacity="0.25" stroke-width="1">
      ${[296, 312].map((ly) => `<line x1="0" y1="${ly}" x2="${W}" y2="${ly}"/>`).join("")}
    </g>
    ${flares()}
    ${flags()}

    <rect x="0" y="330" width="${W}" height="14" fill="#050505"/>
    ${led}

    ${bands.join("\n    ")}
    <g fill="none" stroke="${t.pitchLine}" stroke-opacity="0.55" stroke-width="2.5">
      <line x1="600" y1="344" x2="600" y2="${H}"/>
      <ellipse cx="600" cy="430" rx="190" ry="46"/>
    </g>
    <rect width="${W}" height="${H}" fill="url(#vignette)"/>
    ${rain(W, H, t)}
  </g>

  <g filter="url(#shadow)">
    <rect x="40" y="32" width="84" height="40" fill="${t.red}"/>
    <circle cx="60" cy="52" r="6" fill="#FFFFFF"><animate attributeName="opacity" values="1;0.15;1" dur="1.6s" repeatCount="indefinite"/></circle>
    <text x="74" y="58" font-family="${SANS}" font-size="16" font-weight="bold" letter-spacing="1.5" fill="#FFFFFF">LIVE</text>
    <rect x="124" y="32" width="78" height="40" fill="${t.panel}"/>
    <text x="163" y="58" text-anchor="middle" font-family="${SANS}" font-size="17" font-weight="bold" letter-spacing="2" fill="${t.ink}">SNY</text>
    <rect x="202" y="32" width="92" height="40" fill="${t.gold}"/>
    <text x="248" y="59" text-anchor="middle" font-family="${SANS}" font-size="20" font-weight="bold" fill="#111111">${Math.max(repoCount - 1, 0)} - 0<animate attributeName="opacity" values="1;0" keyTimes="0;0.5" dur="${GOAL_CYCLE}s" calcMode="discrete" repeatCount="indefinite"/></text>
    <text x="248" y="59" text-anchor="middle" font-family="${SANS}" font-size="20" font-weight="bold" fill="#111111" opacity="0">${escapeXml(score)}<animate attributeName="opacity" values="0;1" keyTimes="0;0.5" dur="${GOAL_CYCLE}s" calcMode="discrete" repeatCount="indefinite"/></text>
    <rect x="202" y="32" width="92" height="40" fill="#FFFFFF" opacity="0"><animate attributeName="opacity" values="0;0;0.9;0;0" keyTimes="0;0.5;0.51;0.58;1" dur="${GOAL_CYCLE}s" repeatCount="indefinite"/></rect>
    <rect x="294" y="32" width="78" height="40" fill="${t.panel}"/>
    <text x="333" y="58" text-anchor="middle" font-family="${SANS}" font-size="17" font-weight="bold" letter-spacing="2" fill="${t.ink}">BUG</text>
    <rect x="372" y="32" width="124" height="40" fill="${t.panelAlt}"/>
    <text x="434" y="50" text-anchor="middle" font-family="${MONO}" font-size="16" font-weight="bold" fill="${t.ink}">90<tspan fill="${t.red}">+4'<animate attributeName="opacity" values="1;0.25;1" dur="1.2s" repeatCount="indefinite"/></tspan></text>
    <text x="434" y="65" text-anchor="middle" font-family="${MONO}" font-size="9" letter-spacing="2" fill="${t.gold}">FERGIE TIME</text>
    <rect x="40" y="72" width="456" height="24" fill="${t.panel}" fill-opacity="0.9"/>
    <text x="54" y="88" font-family="${MONO}" font-size="11" letter-spacing="2" fill="${t.inkSoft}">LAGA TERAKHIR &#183; ${formatDate(lastPush)}</text>
  </g>

  <g filter="url(#shadow)">
    <rect x="${W - 268}" y="32" width="228" height="40" rx="20" fill="${t.panel}" fill-opacity="0.92"/>
    <text x="${W - 154}" y="57" text-anchor="middle" font-family="${MONO}" font-size="13" letter-spacing="1" fill="${t.ink}">github.com/${escapeXml(USER)}</text>
  </g>

  ${goalBanner(W, GOAL_CYCLE, t)}

  <g filter="url(#shadow)">
    <rect x="${lower.x}" y="${lower.y}" width="126" height="126" fill="${t.red}"/>
    <image href="${avatar}" xlink:href="${avatar}" x="${lower.x}" y="${lower.y}" width="126" height="126" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo)"/>
    <rect x="166" y="${lower.y}" width="84" height="74" fill="${t.red}"/>
    <text x="208" y="${lower.y + 58}" text-anchor="middle" font-family="${SANS}" font-size="58" font-weight="bold" font-style="italic" fill="#FFFFFF">${SHIRT}</text>
    <rect x="250" y="${lower.y}" width="560" height="74" fill="${t.panel}"/>
    <text x="274" y="${lower.y + 52}" font-family="${SANS}" font-size="44" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">SONNY RILMAN</text>
    <rect x="166" y="${lower.y + 74}" width="644" height="28" fill="${t.redDeep}"/>
    <text x="186" y="${lower.y + 93}" font-family="${SANS}" font-size="14" font-weight="bold" letter-spacing="3.5" fill="#FFFFFF">FULLSTACK DEVELOPER &#183; INDONESIA</text>
    <rect x="166" y="${lower.y + 102}" width="644" height="24" fill="${t.panelAlt}"/>
    <text x="186" y="${lower.y + 119}" font-family="${MONO}" font-size="12" letter-spacing="2.5" fill="${t.inkSoft}">LARAVEL &#183; REACT &#183; TYPESCRIPT &#183; FASTAPI</text>
  </g>
</svg>
`;
}

/* ------------------------------------------------------ judul section --- */

// Latarnya sengaja tembus pandang supaya judul menyatu dengan halaman GitHub.
// Judul di kiri, subtitle dipatok di tepi kanan, garis mengisi sisanya.
// Taksiran lebar teks hanya menentukan di mana garis mulai dan berhenti, jadi
// kalau taksirannya meleset yang berubah cuma panjang garis — dua teks tidak
// pernah bisa saling menabrak.
function renderSection({ number, title, subtitle }, t) {
  const W = 1200;
  const rightEdge = 1192;
  const label = subtitle.toUpperCase();

  const ruleStart = 122 + textWidth(title, 26, 1.5, "sansBold") + 24;
  const ruleEnd = rightEdge - textWidth(label, 11, 3, "mono") - 24;

  const rule =
    ruleEnd - ruleStart > 40
      ? `  <line x1="${ruleStart.toFixed(0)}" y1="38" x2="${ruleEnd.toFixed(0)}" y2="38" stroke="${t.red}" stroke-opacity="0.55" stroke-width="2"/>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="72" viewBox="0 0 ${W} 72" role="img" aria-label="${escapeXml(number)} — ${escapeXml(title)} (${escapeXml(subtitle)})">
  <polygon points="16,16 104,16 92,58 4,58" fill="${t.red}"/>
  <text x="54" y="46" text-anchor="middle" font-family="${SANS}" font-size="24" font-weight="bold" font-style="italic" fill="#FFFFFF">${escapeXml(number)}</text>
  <text x="122" y="47" font-family="${SANS}" font-size="26" font-weight="bold" font-style="italic" letter-spacing="1.5" fill="${t.ink}">${escapeXml(title)}</text>
${rule}
  <text x="${rightEdge}" y="43" text-anchor="end" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">${escapeXml(label)}</text>
</svg>
`;
}

/* ----------------------------------------------------- hasil pertandingan --- */

function renderCard(project, t) {
  const W = 1200;
  const H = 164;
  const lines = wrapText(project.description, 92).slice(0, 2);

  const body = lines
    .map((line, i) => `  <text x="184" y="${90 + i * 24}" font-family="${SANS}" font-size="16.5" fill="${t.inkSoft}">${escapeXml(line)}</text>`)
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(project.title)} — ${escapeXml(project.description)}">
  <defs>
    <clipPath id="card"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath>
  </defs>

  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <rect width="152" height="${H}" fill="${t.red}"/>
    <polygon points="152,0 176,0 152,${H}" fill="${t.redDeep}"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${t.line}" stroke-width="1.5"/>

  <text x="76" y="62" text-anchor="middle" font-family="${MONO}" font-size="12" letter-spacing="4" fill="#FFFFFF" fill-opacity="0.8">LAGA</text>
  <text x="76" y="118" text-anchor="middle" font-family="${SANS}" font-size="56" font-weight="bold" font-style="italic" fill="#FFFFFF">${escapeXml(project.rank)}</text>

  <text x="184" y="56" font-family="${SANS}" font-size="28" font-weight="bold" font-style="italic" fill="${t.ink}">${escapeXml(project.title)}</text>
${body}
  <text x="184" y="144" font-family="${MONO}" font-size="12" letter-spacing="2.4" fill="${t.gold}">${escapeXml(project.stack)}</text>

  <rect x="1060" y="44" width="104" height="76" rx="6" fill="${t.panelAlt}"/>
  <text x="1112" y="68" text-anchor="middle" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">FT</text>
  <text x="1112" y="106" text-anchor="middle" font-family="${SANS}" font-size="34" font-weight="bold" font-style="italic" fill="${t.red}">W</text>
</svg>
`;
}

/* ------------------------------------------------------- susunan pemain --- */

// Lambang diambil dari simple-icons saat build dan ditanam sebagai path, sebab
// SVG di README tidak boleh memuat rujukan keluar. Kalau pengambilannya gagal,
// papannya tetap terbit — hanya tanpa lambang.
async function fetchIcons() {
  const slugs = [...LINEUP, ...BENCH].map((item) => item.slug);
  const paths = new Map();

  await Promise.all(
    slugs.map(async (slug) => {
      try {
        const res = await fetch(`https://cdn.jsdelivr.net/npm/simple-icons@13/icons/${slug}.svg`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const match = /<path\s+d="([^"]+)"/.exec(await res.text());
        if (match) paths.set(slug, match[1]);
      } catch (error) {
        console.warn(`  ! lambang ${slug} dilewati: ${error.message}`);
      }
    }),
  );

  return paths;
}

// Posisi tiap lini sebagai pecahan lebar dan tinggi lapangan, menyerang ke kanan.
const LINES = {
  GK: { x: 0.07, ys: [0.5] },
  DEF: { x: 0.25, ys: [0.14, 0.38, 0.62, 0.86] },
  MID: { x: 0.5, ys: [0.22, 0.5, 0.78] },
  FWD: { x: 0.76, ys: [0.18, 0.5, 0.82] },
};

function renderStack(icons, t) {
  const W = 1200;
  const H = 556;
  const field = { x: 592, y: 92, w: 572, h: 370 };

  const rows = LINEUP.map((player, i) => {
    const y = 112 + i * 38;
    const path = icons.get(player.slug);
    const glyph = path
      ? `  <g transform="translate(92 ${y - 16}) scale(0.8)"><path d="${path}" fill="${t.ink}" fill-opacity="0.85"/></g>`
      : "";
    return `  <rect x="36" y="${y - 20}" width="40" height="28" rx="3" fill="${t.red}"/>
  <text x="56" y="${y}" text-anchor="middle" font-family="${SANS}" font-size="16" font-weight="bold" fill="#FFFFFF">${player.number}</text>
${glyph}
  <text x="126" y="${y}" font-family="${SANS}" font-size="18" font-weight="bold" fill="${t.ink}">${escapeXml(player.name)}</text>
  <text x="548" y="${y}" text-anchor="end" font-family="${MONO}" font-size="12" letter-spacing="2" fill="${t.inkSoft}">${player.position}</text>
  <line x1="36" y1="${y + 13}" x2="548" y2="${y + 13}" stroke="${t.line}" stroke-width="1"/>`;
  }).join("\n");

  const seen = {};
  const dots = LINEUP.map((player) => {
    const line = LINES[player.position];
    const slot = (seen[player.position] = (seen[player.position] ?? -1) + 1);
    const cx = field.x + line.x * field.w;
    const cy = field.y + line.ys[slot] * field.h;
    return `  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="17" fill="${t.red}" stroke="#FFFFFF" stroke-width="2.5"/>
  <text x="${cx.toFixed(1)}" y="${(cy + 5).toFixed(1)}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="bold" fill="#FFFFFF">${player.number}</text>
  <text x="${cx.toFixed(1)}" y="${(cy + 35).toFixed(1)}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="bold" fill="#FFFFFF" stroke="#000000" stroke-opacity="0.45" stroke-width="3" paint-order="stroke">${escapeXml(player.name)}</text>`;
  }).join("\n");

  const benchWidth = field.w / BENCH.length;
  const bench = BENCH.map((sub, i) => {
    const x = field.x + i * benchWidth;
    return `  <rect x="${x.toFixed(1)}" y="510" width="34" height="26" rx="3" fill="${t.panelAlt}" stroke="${t.line}"/>
  <text x="${(x + 17).toFixed(1)}" y="528" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="bold" fill="${t.ink}">${sub.number}</text>
  <text x="${(x + 44).toFixed(1)}" y="528" font-family="${SANS}" font-size="15" fill="${t.ink}">${escapeXml(sub.name)}</text>`;
  }).join("\n");

  const label = `Susunan pemain ${FORMATION}: ${LINEUP.map((p) => `${p.number} ${p.name}`).join(", ")}. Cadangan: ${BENCH.map((p) => p.name).join(", ")}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(label)}">
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${t.panel}" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="52" font-family="${SANS}" font-size="22" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">STARTING XI</text>
  <text x="${W - 36}" y="52" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="3" fill="${t.gold}">FORMASI ${FORMATION}</text>
  <rect x="36" y="66" width="${W - 72}" height="3" fill="${t.red}"/>

${rows}

  <clipPath id="field"><rect x="${field.x}" y="${field.y}" width="${field.w}" height="${field.h}" rx="6"/></clipPath>
  <g clip-path="url(#field)">${pitch(field, t)}</g>
${dots}

  <text x="${field.x}" y="496" font-family="${MONO}" font-size="12" letter-spacing="3" fill="${t.inkSoft}">CADANGAN</text>
${bench}
</svg>
`;
}

/* ------------------------------------------------------ penguasaan bola --- */

function renderStats({ repoCount, languages }, t) {
  const W = 1200;
  const rowH = 44;
  const top = 116;
  const H = top + languages.length * rowH + 8;
  const barX = 240;
  const barW = 820;
  const leader = languages[0]?.share || 1;

  // Bar diskalakan terhadap bahasa teratas supaya perbedaannya terbaca; angka
  // persennya tetap porsi sebenarnya dari seluruh kode.
  const rows = languages
    .map((lang, i) => {
      const y = top + i * rowH;
      const width = Math.max(4, (lang.share / leader) * barW);
      return `  <text x="36" y="${y}" font-family="${SANS}" font-size="17" font-weight="bold" fill="${t.ink}">${escapeXml(lang.name)}</text>
  <rect x="${barX}" y="${y - 13}" width="${barW}" height="14" rx="7" fill="${t.panelAlt}"/>
  <rect x="${barX}" y="${y - 13}" width="${width.toFixed(1)}" height="14" rx="7" fill="${i === 0 ? t.red : t.redDeep}"/>
  <text x="${W - 36}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="15" fill="${t.ink}">${lang.share.toFixed(1)}%</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Komposisi bahasa pada ${repoCount} repositori publik">
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${t.panel}" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="52" font-family="${SANS}" font-size="22" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">PENGUASAAN BOLA</text>
  <text x="${W - 36}" y="52" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="1.5" fill="${t.inkSoft}">${repoCount} repositori publik</text>
  <rect x="36" y="66" width="${W - 72}" height="3" fill="${t.red}"/>

${rows}
</svg>
`;
}

/* --------------------------------------------------------- profil pemain --- */

// Jersey dilihat dari belakang, tergantung di hanger. Digambar di kotak 300×300
// lalu digeser ke tempatnya; warnanya mengikuti kit tema yang sedang aktif.
function jersey(x, y, scale, t) {
  const body =
    "M98 24C122 40 178 40 202 24L262 48 298 118 250 140 236 112 236 292 64 292 64 112 50 140 2 118 38 48Z";
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M98 24 150 0 202 24" fill="none" stroke="#8A9099" stroke-width="3" stroke-linejoin="round"/>
    <path d="M150 0V-12a8 8 0 1 1 8-8" fill="none" stroke="#8A9099" stroke-width="3" stroke-linecap="round"/>
    <path d="${body}" fill="${t.kitBody}" stroke="${t.kitEdge}" stroke-width="2" stroke-linejoin="round"/>
    <path d="${body}" fill="url(#fabric)"/>
    <path d="M98 24C122 40 178 40 202 24" fill="none" stroke="${t.kitTrim}" stroke-width="9" stroke-linecap="round"/>
    <path d="M2 118 50 140M298 118 250 140" stroke="${t.kitTrim}" stroke-width="9" stroke-linecap="round"/>
    <path d="M64 120V292M236 120V292" stroke="#111111" stroke-opacity="0.55" stroke-width="4"/>
    <text x="150" y="96" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="bold" letter-spacing="4" fill="${t.kitInk}">${escapeXml(PROFILE.shirtName)}</text>
    <text x="150" y="252" text-anchor="middle" font-family="${SANS}" font-size="150" font-weight="bold" fill="${t.kitInk}" stroke="#111111" stroke-opacity="0.35" stroke-width="3" paint-order="stroke">${SHIRT}</text>
  </g>`;
}

// Celana dan kaus kaki di bawah jersey: merah-putih-hitam lengkap adalah
// kombinasi yang membuat kit kandangnya langsung dikenali. Ukurannya mengikuti
// badan jersey yang sudah diperkecil, supaya satu set terlihat sepadan.
function shortsAndSocks(cx, y, t) {
  const shorts =
    "M-60 0H60L70 54Q71 60 65 60.5L9 58Q4 57.5 3 52L0 36-3 52Q-4 57.5-9 58L-65 60.5Q-71 60-70 54Z";
  const stripes = t.kitSocks === "#111111" ? ["#DA291C", "#FFFFFF"] : ["#DA291C", "#111111"];

  const sock = (sx) => `<g transform="translate(${sx} ${y + 72})">
      <path d="M-12 0H12V52Q12 64 0 64-12 64-12 52Z" fill="${t.kitSocks}" stroke="#000000" stroke-opacity="0.35" stroke-width="1.2"/>
      <path d="M-12 0H12V52Q12 64 0 64-12 64-12 52Z" fill="url(#fabric)"/>
      <rect x="-14" y="0" width="28" height="13" rx="2" fill="${t.kitSocks}" stroke="#000000" stroke-opacity="0.35" stroke-width="1.2"/>
      <rect x="-14" y="3" width="28" height="3.5" fill="${stripes[0]}"/>
      <rect x="-14" y="8" width="28" height="2.5" fill="${stripes[1]}"/>
    </g>`;

  return `<g>
    <g transform="translate(${cx} ${y})">
      <path d="${shorts}" fill="${t.kitShorts}" stroke="#000000" stroke-opacity="0.35" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="${shorts}" fill="url(#fabric)"/>
      <rect x="-60" y="0" width="120" height="9" fill="#000000" fill-opacity="0.08"/>
      <path d="M-60 1.2H60" stroke="${t.red}" stroke-width="2.5"/>
      <path d="M-4 9-7 20M4 9 7 20" stroke="#8A9099" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M61 9 69.4 53M-61 9-69.4 53" stroke="${t.red}" stroke-width="3.5"/>
    </g>
    ${sock(cx - 34)}
    ${sock(cx + 34)}
  </g>`;
}

function renderProfile({ languages, debut }, t) {
  const W = 1200;
  const H = 470;
  const facts = [
    ["NAMA", PROFILE.name],
    ["POSISI", PROFILE.position],
    ["NOMOR PUNGGUNG", String(SHIRT)],
    ["ASAL", PROFILE.origin],
    ["DEBUT", String(debut)],
    ["KAKI TERKUAT", languages[0]?.name ?? "—"],
  ];

  const grid = facts
    .map(([label, value], i) => {
      const x = 470 + (i % 2) * 350;
      const y = 120 + Math.floor(i / 2) * 72;
      return `  <text x="${x}" y="${y}" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">${label}</text>
  <text x="${x}" y="${y + 30}" font-family="${SANS}" font-size="22" font-weight="bold" fill="${t.ink}">${escapeXml(value)}</text>`;
    })
    .join("\n");

  const quote = wrapText(`“${PROFILE.quote}”`, 62)
    .slice(0, 2)
    .map((line, i) => `  <text x="498" y="${368 + i * 28}" font-family="${SANS}" font-size="19" font-style="italic" fill="${t.ink}">${escapeXml(line)}</text>`)
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Profil pemain: ${escapeXml(PROFILE.name)}, nomor ${SHIRT}, ${escapeXml(PROFILE.position)}. ${escapeXml(PROFILE.quote)}">
  <defs>
    <clipPath id="card"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath>
    <radialGradient id="spot" cx="0.5" cy="0.35" r="0.6">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fabric" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/>
      <stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.18"/>
    </linearGradient>
  </defs>

  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <rect width="420" height="${H}" fill="${t.panelAlt}"/>
    <rect width="420" height="${H}" fill="url(#spot)"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="44" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.gold}">${t.kitName}</text>
  ${jersey(104, 70, 0.7, t)}
  ${shortsAndSocks(209, 290, t)}

  <g transform="translate(1080 60) rotate(-8)">
    <rect x="-82" y="-28" width="164" height="56" rx="6" fill="none" stroke="${t.gold}" stroke-width="3"/>
    <rect x="-76" y="-22" width="152" height="44" rx="4" fill="none" stroke="${t.gold}" stroke-width="1"/>
    <text x="0" y="-4" text-anchor="middle" font-family="${MONO}" font-size="9" letter-spacing="3" fill="${t.gold}">LULUSAN AKADEMI</text>
    <text x="0" y="16" text-anchor="middle" font-family="${SANS}" font-size="19" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.gold}">CLASS OF '${String(debut).slice(2)}</text>
  </g>

${grid}

  <rect x="470" y="334" width="694" height="104" rx="6" fill="${t.panelAlt}"/>
  <rect x="470" y="334" width="6" height="104" fill="${t.red}"/>
${quote}
  <text x="498" y="424" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">— KOMENTATOR SIARAN</text>
</svg>
`;
}

/* --------------------------------------------------------- berita transfer --- */

// Repo yang paling baru dibuat diumumkan sebagai rekrutan. Dua minggu pertama
// tampil sebagai breaking news; setelah itu turun jadi catatan rekrutan
// terakhir, jadi README tidak perlu disunting saat beritanya basi.
const FRESH_DAYS = 14;

function renderTransfer({ signing }, t) {
  const W = 1200;
  const H = 128;
  if (!signing) signing = { name: "—", language: null, createdAt: new Date().toISOString() };
  const age = (Date.now() - new Date(signing.createdAt).getTime()) / 86_400_000;
  const fresh = age <= FRESH_DAYS;

  const kicker = fresh ? "BREAKING" : "BURSA TRANSFER";
  const headline = fresh ? `RESMI! Sonny Rilman merekrut ${signing.name}` : `Rekrutan terakhir: ${signing.name}`;
  const detail = [signing.language, `${fresh ? "diumumkan" : "didatangkan"} ${formatDate(signing.createdAt)}`].filter(Boolean).join(" · ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(`${headline}. ${detail}`)}">
  <defs><clipPath id="card"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath></defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <rect width="252" height="${H}" fill="${fresh ? t.red : t.panelAlt}"/>
    <polygon points="252,0 276,0 252,${H}" fill="${fresh ? t.redDeep : t.line}"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${fresh ? t.red : t.line}" stroke-width="1.5"/>

  <circle cx="44" cy="58" r="7" fill="${fresh ? "#FFFFFF" : t.red}">${fresh ? '<animate attributeName="opacity" values="1;0.2;1" dur="1s" repeatCount="indefinite"/>' : ""}</circle>
  <text x="60" y="64" font-family="${SANS}" font-size="17" font-weight="bold" font-style="italic" letter-spacing="2" fill="${fresh ? "#FFFFFF" : t.ink}">${kicker}</text>
  <text x="36" y="90" font-family="${MONO}" font-size="10" letter-spacing="3" fill="${fresh ? "#FFFFFF" : t.inkSoft}" fill-opacity="0.8">${fresh ? "BERITA TRANSFER" : "TERKONFIRMASI"}</text>

  <text x="306" y="62" font-family="${SANS}" font-size="30" font-weight="bold" font-style="italic" fill="${t.ink}">${escapeXml(headline)}</text>
  <text x="306" y="94" font-family="${MONO}" font-size="13" letter-spacing="2" fill="${t.gold}">${escapeXml(detail.toUpperCase())}</text>
  <text x="${W - 36}" y="94" text-anchor="end" font-family="${MONO}" font-size="12" letter-spacing="2" fill="${t.red}">LIHAT REPO &#8594;</text>
</svg>
`;
}

/* ------------------------------------------------------------ papan jalan --- */

// Papan nama jalan gaya Inggris di dinding bata merah: huruf hitam di pelat
// putih, kode pos distrik berwarna merah. M16 adalah distrik tempat stadion.
function renderStreet(t) {
  const W = 1200;
  const H = 150;
  const sign = { w: 620, h: 96 };
  const sx = (W - sign.w) / 2;
  const sy = (H - sign.h) / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Papan nama jalan: Sonny Rilman Way, M16">
  <defs>
    <pattern id="bricks" width="64" height="26" patternUnits="userSpaceOnUse">
      <rect width="64" height="26" fill="#5A1E14"/>
      <rect x="1" y="1" width="62" height="11" fill="#8E3424"/>
      <rect x="-31" y="14" width="62" height="11" fill="#7C2C1E"/>
      <rect x="33" y="14" width="62" height="11" fill="#9A3B29"/>
    </pattern>
    <radialGradient id="lamp" cx="0.5" cy="0.4" r="0.7">
      <stop offset="0" stop-color="#FFD9A0" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.45"/>
    </radialGradient>
    <clipPath id="wall"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath>
    ${shadowDef(t)}
  </defs>
  <g clip-path="url(#wall)">
    <rect width="${W}" height="${H}" fill="url(#bricks)"/>
    <rect width="${W}" height="${H}" fill="url(#lamp)"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${t.line}" stroke-width="1.5"/>

  <g filter="url(#shadow)">
    <rect x="${sx}" y="${sy}" width="${sign.w}" height="${sign.h}" rx="8" fill="#FFFFFF"/>
  </g>
  <rect x="${sx + 6}" y="${sy + 6}" width="${sign.w - 12}" height="${sign.h - 12}" rx="5" fill="none" stroke="#111111" stroke-width="4"/>
  <circle cx="${sx + 18}" cy="${sy + 18}" r="2.5" fill="#9AA0A6"/>
  <circle cx="${sx + sign.w - 18}" cy="${sy + 18}" r="2.5" fill="#9AA0A6"/>
  <circle cx="${sx + 18}" cy="${sy + sign.h - 18}" r="2.5" fill="#9AA0A6"/>
  <circle cx="${sx + sign.w - 18}" cy="${sy + sign.h - 18}" r="2.5" fill="#9AA0A6"/>
  <text x="${sx + 44}" y="${sy + 62}" font-family="${SANS}" font-size="40" font-weight="bold" letter-spacing="1" fill="#111111">SONNY RILMAN WAY</text>
  <text x="${sx + sign.w - 40}" y="${sy + 62}" text-anchor="end" font-family="${SANS}" font-size="40" font-weight="bold" fill="#DA291C">M16</text>
</svg>
`;
}

/* ------------------------------------------------------------------ syal --- */

// Pembatas antar-section berupa syal suporter: blok merah, putih, dan hitam
// bergantian, rumbai di kedua ujung, dan nama di tengah seperti syal sungguhan.
function renderScarf(t) {
  const W = 1200;
  const H = 44;
  const x0 = 40;
  const x1 = W - 40;
  const colors = ["#DA291C", "#FFFFFF", "#DA291C", "#111111"];
  const block = 28;

  const blocks = [];
  for (let x = x0, i = 0; x < x1; x += block, i += 1) {
    blocks.push(`<rect x="${x}" y="8" width="${Math.min(block, x1 - x)}" height="28" fill="${colors[i % colors.length]}"/>`);
  }

  const fringe = (from, to) =>
    Array.from({ length: 7 }, (_, i) => {
      const y = 10 + i * 4;
      return `<line x1="${from}" y1="${y}" x2="${to}" y2="${y + (i % 2 ? 1 : -1)}" stroke="${i % 2 ? "#FFFFFF" : "#DA291C"}" stroke-width="2" stroke-linecap="round"/>`;
    }).join("");

  const plate = 320;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Syal suporter merah, putih, hitam bertuliskan Sonny Rilman">
  <g>${fringe(x0, x0 - 24)}${fringe(x1, x1 + 24)}</g>
  ${blocks.join("")}
  <rect x="${(W - plate) / 2}" y="8" width="${plate}" height="28" fill="#111111"/>
  <text x="${W / 2}" y="27" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="bold" letter-spacing="5" fill="#FFFFFF">SONNY RILMAN &#183; ${SHIRT}</text>
  <g stroke="#000000" stroke-opacity="0.12">${[14, 20, 26, 32].map((y) => `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}"/>`).join("")}</g>
  <rect x="${x0}" y="8" width="${x1 - x0}" height="28" fill="none" stroke="#000000" stroke-opacity="0.3"/>
</svg>
`;
}

/* ----------------------------------------------------------- lemari trofi --- */

// Isi lemari diturunkan dari data GitHub yang sudah diambil — tidak ada trofi
// yang ditulis tangan, jadi angkanya selalu jujur dan ikut berubah sendiri.
function renderTrophies({ repoCount, languages, languageCount, followers, debut }, t) {
  const W = 1200;
  const H = 346;
  const seasons = new Date().getUTCFullYear() - debut + 1;
  const trophies = [
    { value: String(repoCount), label: "PENAMPILAN", note: "repositori publik" },
    { value: languages[0]?.name ?? "—", label: "TOP SKOR", note: "bahasa terbanyak" },
    { value: String(languageCount ?? "—"), label: "RAGAM BAHASA", note: "bahasa pernah dipakai" },
    { value: String(seasons), label: "MUSIM", note: `sejak ${debut}` },
    { value: String(followers), label: "SUPORTER", note: "pengikut GitHub" },
  ];

  const cups = trophies
    .map((trophy, i) => {
      const cx = 120 + i * 240;
      return `  <ellipse cx="${cx}" cy="166" rx="90" ry="70" fill="url(#spot)"/>
  <g transform="translate(${cx - 40} 112)">
    <path d="M10 8C-6 8-6 34 14 38M70 8C86 8 86 34 66 38" fill="none" stroke="url(#gold)" stroke-width="5"/>
    <path d="M10 0H70V20C70 48 54 62 40 62 26 62 10 48 10 20Z" fill="url(#gold)"/>
    <rect x="36" y="62" width="8" height="16" fill="url(#gold)"/>
    <rect x="24" y="78" width="32" height="8" rx="2" fill="url(#gold)"/>
    <rect x="16" y="86" width="48" height="14" rx="2" fill="#222222"/>
  </g>
  <text x="${cx}" y="262" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="bold" font-style="italic" fill="${t.ink}">${escapeXml(trophy.value)}</text>
  <text x="${cx}" y="288" text-anchor="middle" font-family="${MONO}" font-size="12" letter-spacing="3" fill="${t.gold}">${trophy.label}</text>
  <text x="${cx}" y="310" text-anchor="middle" font-family="${SANS}" font-size="13" fill="${t.inkSoft}">${escapeXml(trophy.note)}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lemari trofi: ${escapeXml(trophies.map((x) => `${x.value} ${x.label.toLowerCase()}`).join(", "))}">
  <defs>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFE38A"/>
      <stop offset="0.5" stop-color="#E0AE2E"/>
      <stop offset="1" stop-color="#A87A12"/>
    </linearGradient>
    <radialGradient id="spot">
      <stop offset="0" stop-color="${t.gold}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${t.gold}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${t.panel}" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="52" font-family="${SANS}" font-size="22" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">RUANG TROFI</text>
  <text x="${W - 36}" y="52" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="1.5" fill="${t.inkSoft}">diperbarui otomatis</text>
  <rect x="36" y="66" width="${W - 72}" height="3" fill="${t.red}"/>

  <path d="M260 104V92H540M660 92H940V104" fill="none" stroke="${t.gold}" stroke-width="2"/>
  <text x="600" y="97" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="bold" font-style="italic" letter-spacing="6" fill="${t.gold}">TREBLE</text>
${cups}
  <rect x="36" y="212" width="${W - 72}" height="10" rx="2" fill="${t.panelAlt}" stroke="${t.line}"/>
</svg>
`;
}

/* -------------------------------------------------------------- peta panas --- */

// Kalender kontribusi setahun digelar di atas lapangan seperti heatmap pemain
// di siaran: minggu dari kiri ke kanan, hari dari atas ke bawah. Titik-titiknya
// dikaburkan, lalu tingkat kepekatannya dipetakan ke gradasi merah–kuning,
// jadi hari yang ramai menyala dan minggu yang sepi tetap rumput.
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function renderHeatmap({ calendar }, t) {
  const W = 1200;
  const H = 470;
  const field = { x: 36, y: 88, w: W - 72, h: 300 };
  const startDow = new Date(`${calendar[0].date}T00:00:00Z`).getUTCDay();
  const cols = Math.ceil((calendar.length + startDow) / 7);
  const colX = (col) => field.x + 22 + (col * (field.w - 44)) / Math.max(cols - 1, 1);
  const total = calendar.reduce((sum, day) => sum + day.count, 0);
  const strength = [0, 0.4, 0.6, 0.8, 1];

  const spots = calendar
    .map((day, i) => {
      if (day.level === 0) return "";
      const col = Math.floor((i + startDow) / 7);
      const dow = (i + startDow) % 7;
      const cy = field.y + 26 + (dow * (field.h - 52)) / 6;
      return `<circle cx="${colX(col).toFixed(1)}" cy="${cy.toFixed(1)}" r="17" fill-opacity="${strength[day.level]}"/>`;
    })
    .join("");

  const months = calendar
    .map((day, i) => ({ day, col: Math.floor((i + startDow) / 7) }))
    .filter(({ day }, i) => i > 3 && day.date.endsWith("-01"))
    .map(({ day, col }) => `<text x="${colX(col).toFixed(1)}" y="${field.y + field.h + 24}" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${t.inkSoft}">${BULAN[Number(day.date.slice(5, 7)) - 1]}</text>`)
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peta panas kontribusi: ${total} kontribusi dalam setahun terakhir">
  <defs>
    <filter id="heat" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="11"/>
      <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="0 0.62 0.86 1 1"/>
        <feFuncG type="table" tableValues="0 0.06 0.16 0.6 0.92"/>
        <feFuncB type="table" tableValues="0 0.04 0.1 0.1 0.25"/>
        <feFuncA type="table" tableValues="0 0.6 0.78 0.88 0.95"/>
      </feComponentTransfer>
    </filter>
    <linearGradient id="ramp" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#9E1009"/>
      <stop offset="0.5" stop-color="#DB2A1A"/>
      <stop offset="0.8" stop-color="#FF991A"/>
      <stop offset="1" stop-color="#FFEB40"/>
    </linearGradient>
    <clipPath id="field"><rect x="${field.x}" y="${field.y}" width="${field.w}" height="${field.h}" rx="6"/></clipPath>
  </defs>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${t.panel}" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="52" font-family="${SANS}" font-size="22" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">PETA PANAS</text>
  <text x="${W - 36}" y="52" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="1.5" fill="${t.inkSoft}">${total} kontribusi setahun terakhir</text>
  <rect x="36" y="66" width="${W - 72}" height="3" fill="${t.red}"/>

  <g clip-path="url(#field)">
    ${pitch(field, t)}
    <g fill="#FFFFFF" filter="url(#heat)">${spots}</g>
  </g>
  ${months}

  <text x="${W - 236}" y="${H - 18}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.inkSoft}">sepi</text>
  <rect x="${W - 226}" y="${H - 28}" width="150" height="10" rx="5" fill="url(#ramp)"/>
  <text x="${W - 66}" y="${H - 18}" font-family="${MONO}" font-size="11" fill="${t.inkSoft}">ramai</text>
</svg>
`;
}

/* ------------------------------------------------------- jadwal dan form --- */

// Form lima minggu terakhir, dari yang terlama: menang kalau minggu itu aktif
// tiga hari atau lebih, seri kalau satu-dua hari, kalah kalau kosong.
function formGuide(calendar) {
  const weeks = [];
  for (let end = calendar.length; weeks.length < 5 && end > 0; end -= 7) {
    const active = calendar.slice(Math.max(end - 7, 0), end).filter((day) => day.count > 0).length;
    weeks.unshift(active >= 3 ? "W" : active > 0 ? "D" : "L");
  }
  return weeks;
}

const FORM_COLORS = { W: "#1F9D55", D: "#8A919C", L: "#DA291C" };

function renderFixtures({ recent, calendar }, t) {
  const W = 1200;
  const top = 116;
  const rowH = 48;
  const H = top + recent.length * rowH + 4;
  const form = formGuide(calendar);

  const badges = form
    .map((result, i) => {
      const cx = W - 36 - 15 - (form.length - 1 - i) * 36;
      return `<circle cx="${cx}" cy="46" r="14" fill="${FORM_COLORS[result]}"/>
  <text x="${cx}" y="51" text-anchor="middle" font-family="${SANS}" font-size="13" font-weight="bold" fill="#FFFFFF">${result}</text>`;
    })
    .join("\n  ");

  const rows = recent
    .map((repo, i) => {
      const y = top + i * rowH;
      return `  <text x="36" y="${y}" font-family="${MONO}" font-size="13" fill="${t.inkSoft}">${formatDate(repo.pushedAt)}</text>
  <text x="176" y="${y}" font-family="${SANS}" font-size="17" font-weight="bold" fill="${t.ink}">SNY</text>
  <text x="224" y="${y}" font-family="${SANS}" font-size="14" font-style="italic" font-weight="bold" fill="${t.red}">vs</text>
  <text x="254" y="${y}" font-family="${SANS}" font-size="17" font-weight="bold" fill="${t.ink}">${escapeXml(repo.name)}</text>
  <text x="860" y="${y}" font-family="${MONO}" font-size="12" letter-spacing="2" fill="${t.gold}">${escapeXml((repo.language ?? "—").toUpperCase())}</text>
  <rect x="${W - 96}" y="${y - 19}" width="60" height="26" rx="4" fill="${t.panelAlt}"/>
  <text x="${W - 66}" y="${y}" text-anchor="middle" font-family="${MONO}" font-size="12" letter-spacing="2" fill="${t.inkSoft}">FT</text>
  <line x1="36" y1="${y + 18}" x2="${W - 36}" y2="${y + 18}" stroke="${t.line}"/>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Jadwal dan hasil: ${escapeXml(recent.map((r) => r.name).join(", "))}. Form lima minggu: ${form.join(" ")}">
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${t.panel}" stroke="${t.line}" stroke-width="1.5"/>

  <text x="36" y="52" font-family="${SANS}" font-size="22" font-weight="bold" font-style="italic" letter-spacing="1" fill="${t.ink}">JADWAL &amp; HASIL</text>
  <text x="${W - 36 - form.length * 36 - 10}" y="51" text-anchor="end" font-family="${MONO}" font-size="12" letter-spacing="3" fill="${t.inkSoft}">FORM</text>
  ${badges}
  <rect x="36" y="66" width="${W - 72}" height="3" fill="${t.red}"/>

${rows}
</svg>
`;
}

/* ------------------------------------------------------- pemain terbaik --- */

function renderMotm({ recent }, t) {
  const W = 1200;
  const H = 190;
  const repo = recent[0];
  const lines = wrapText(repo.description ?? "Belum ada deskripsi — kodenya yang bicara.", 86).slice(0, 2);
  const star = "M0-30 8.8-12.1 28.5-9.3 14.3 4.6 17.6 24.3 0 15 -17.6 24.3-14.3 4.6-28.5-9.3-8.8-12.1Z";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pemain terbaik laga: ${escapeXml(repo.name)}${repo.description ? ` — ${escapeXml(repo.description)}` : ""}">
  <defs>
    <clipPath id="card"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFE38A"/>
      <stop offset="0.5" stop-color="#E0AE2E"/>
      <stop offset="1" stop-color="#A87A12"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <rect width="210" height="${H}" fill="url(#gold)"/>
    <polygon points="210,0 236,0 210,${H}" fill="#A87A12"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${t.gold}" stroke-opacity="0.6" stroke-width="2"/>

  <path d="${star}" transform="translate(105 70)" fill="#FFFFFF" stroke="#7A5A0E" stroke-opacity="0.4" stroke-width="2"/>
  <text x="105" y="134" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="2" fill="#2A1E04">PEMAIN</text>
  <text x="105" y="154" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="2" fill="#2A1E04">TERBAIK LAGA</text>

  <text x="266" y="46" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.gold}">LAGA TERAKHIR &#183; ${formatDate(repo.pushedAt)}</text>
  <text x="266" y="86" font-family="${SANS}" font-size="32" font-weight="bold" font-style="italic" fill="${t.ink}">${escapeXml(repo.name)}</text>
${lines.map((line, i) => `  <text x="266" y="${118 + i * 24}" font-family="${SANS}" font-size="16.5" fill="${t.inkSoft}">${escapeXml(line)}</text>`).join("\n")}
  <text x="${W - 36}" y="${H - 24}" text-anchor="end" font-family="${MONO}" font-size="12" letter-spacing="2" fill="${t.red}">${escapeXml((repo.language ?? "").toUpperCase())}${repo.language ? " &#183; " : ""}LIHAT REPO &#8594;</text>
</svg>
`;
}

/* ------------------------------------------------------------------ tiket --- */

// Ajakan kontak berupa tiket masuk. Lekuk di garis sobek dibentuk langsung di
// path tepinya, jadi latar halaman ikut terlihat di sana pada kedua tema.
function renderTicket(t) {
  const W = 1200;
  const H = 230;
  const cut = 900;
  const r = 16;
  const outline = `M${r} 1H${cut - r}A${r} ${r} 0 0 0 ${cut + r} 1H${W - r}A${r - 1} ${r - 1} 0 0 1 ${W - 1} ${r}V${H - r}A${r - 1} ${r - 1} 0 0 1 ${W - r} ${H - 1}H${cut + r}A${r} ${r} 0 0 0 ${cut - r} ${H - 1}H${r}A${r - 1} ${r - 1} 0 0 1 1 ${H - r}V${r}A${r - 1} ${r - 1} 0 0 1 ${r} 1Z`;

  const random = mulberry32(707);
  const bars = [];
  for (let x = cut + 40; x < W - 40; ) {
    const w = 1 + Math.floor(random() * 4);
    if (random() > 0.35) bars.push(`<rect x="${x}" y="150" width="${w}" height="44" fill="${t.ink}"/>`);
    x += w + 2;
  }

  const seats = [
    ["TRIBUN", "STRETFORD END"],
    ["BLOK", "RED ARMY"],
    ["BARIS", "07"],
    ["KURSI", "07"],
    ["KICK-OFF", "KAPAN SAJA"],
  ];
  const info = seats
    .map(([label, value], i) => {
      const x = [60, 260, 410, 520, 630][i];
      return `  <text x="${x}" y="136" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">${label}</text>
  <text x="${x}" y="162" font-family="${SANS}" font-size="19" font-weight="bold" fill="${t.ink}">${value}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tiket masuk: klik untuk menghubungi Sonny Rilman lewat LinkedIn">
  <defs><clipPath id="ticket"><path d="${outline}"/></clipPath></defs>
  <g clip-path="url(#ticket)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <rect width="18" height="${H}" fill="${t.red}"/>
    <rect x="${cut}" width="${W - cut}" height="${H}" fill="${t.panelAlt}"/>
  </g>
  <path d="${outline}" fill="none" stroke="${t.line}" stroke-width="2"/>
  <line x1="${cut}" y1="${r + 8}" x2="${cut}" y2="${H - r - 8}" stroke="${t.inkSoft}" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="6 7"/>

  <text x="60" y="48" font-family="${MONO}" font-size="12" letter-spacing="4" fill="${t.gold}">TIKET MASUK &#183; LAGA PERSAHABATAN</text>
  <text x="60" y="94" font-family="${SANS}" font-size="36" font-weight="bold" font-style="italic" fill="${t.ink}">SONNY RILMAN <tspan fill="${t.red}">vs</tspan> PROJECT KAMU</text>
${info}
  <text x="60" y="204" font-family="${SANS}" font-size="15" fill="${t.inkSoft}">Klik tiket ini untuk ngobrol lewat LinkedIn &#8594;</text>

  <text x="${(cut + W) / 2}" y="52" text-anchor="middle" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">MASUK 1 ORANG</text>
  <text x="${(cut + W) / 2}" y="100" text-anchor="middle" font-family="${SANS}" font-size="36" font-weight="bold" font-style="italic" letter-spacing="2" fill="${t.red}">KONTAK</text>
  <text x="${(cut + W) / 2}" y="128" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${t.inkSoft}">linkedin.com/in/sonnyrilman</text>
  ${bars.join("")}
</svg>
`;
}

/* -------------------------------------------------------------------- VAR --- */

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function longestStreak(calendar) {
  let best = 0;
  let run = 0;
  for (const day of calendar) {
    run = day.count > 0 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function renderVar({ calendar, oldest }, t) {
  const W = 1200;
  const H = 330;
  const byDay = new Array(7).fill(0);
  for (const day of calendar) byDay[new Date(`${day.date}T00:00:00Z`).getUTCDay()] += day.count;
  const busiest = byDay.indexOf(Math.max(...byDay));
  const total = calendar.reduce((sum, day) => sum + day.count, 0);

  const byMonth = new Map();
  for (const day of calendar) byMonth.set(day.date.slice(0, 7), (byMonth.get(day.date.slice(0, 7)) ?? 0) + day.count);
  const [busiestMonth, monthCount] = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0];
  const monthLabel = `${BULAN[Number(busiestMonth.slice(5, 7)) - 1]} ${busiestMonth.slice(0, 4)} · ${monthCount}`;

  const facts = [
    ["BULAN TERSIBUK", total > 0 ? monthLabel : "—"],
    ["HARI PALING PRODUKTIF", total > 0 ? HARI[busiest] : "—"],
    ["REKOR BERUNTUN", `${longestStreak(calendar)} hari`],
    ["HARI AKTIF SETAHUN", `${calendar.filter((d) => d.count > 0).length} hari`],
    ["KONTRIBUSI SETAHUN", String(total)],
    ["REPO TERTUA", oldest ? `${oldest.name} (${oldest.createdAt.slice(0, 4)})` : "—"],
  ];

  const grid = facts
    .map(([label, value], i) => {
      const x = 60 + (i % 3) * 370;
      const y = 112 + Math.floor(i / 3) * 76;
      return `  <text x="${x}" y="${y}" font-family="${MONO}" font-size="11" letter-spacing="3" fill="#8FE3A6">${label}</text>
  <text x="${x}" y="${y + 32}" font-family="${SANS}" font-size="${value.length > 22 ? 18 : 24}" font-weight="bold" fill="#F4F4F5">${escapeXml(value)}</text>`;
    })
    .join("\n");

  const bracket = (x, y, dx, dy) => `<path d="M${x} ${y + dy * 22}V${y}H${x + dx * 22}" fill="none" stroke="#8FE3A6" stroke-width="3"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tinjauan VAR: ${escapeXml(facts.map(([l, v]) => `${l.toLowerCase()} ${v}`).join(", "))}">
  <defs>
    <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#FFFFFF" fill-opacity="0.035"/></pattern>
    <clipPath id="screen"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10"/></clipPath>
  </defs>
  <g clip-path="url(#screen)">
    <rect width="${W}" height="${H}" fill="#0B1410"/>
    <rect width="${W}" height="${H}" fill="url(#scan)"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${t.line}" stroke-width="1.5"/>
  ${bracket(24, 24, 1, 1)}${bracket(W - 24, 24, -1, 1)}${bracket(24, H - 24, 1, -1)}${bracket(W - 24, H - 24, -1, -1)}

  <circle cx="64" cy="54" r="7" fill="${t.red}"><animate attributeName="opacity" values="1;0.2;1" dur="1.2s" repeatCount="indefinite"/></circle>
  <text x="80" y="60" font-family="${MONO}" font-size="14" font-weight="bold" letter-spacing="4" fill="#F4F4F5">TINJAUAN VAR</text>
  <text x="${W - 60}" y="60" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="2" fill="#8FE3A6">REPLAY &#183; 365 HARI</text>

${grid}

  <rect x="60" y="${H - 62}" width="${W - 120}" height="34" rx="4" fill="#1F9D55"/>
  <text x="${W / 2}" y="${H - 39}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="4" fill="#FFFFFF">KEPUTUSAN WASIT: GOL SAH &#10003; LANJUTKAN NGODING</text>
</svg>
`;
}

/* ---------------------------------------------------------- running text --- */

// Teks berjalan memakai animasi SVG bawaan, yang tetap jalan walau gambar
// dimuat lewat <img>. Salinannya ditaruh pada jarak tetap P lalu seluruh
// barisan digeser tepat sejauh P, jadi putarannya menyambung tanpa lompatan
// berapa pun lebar teks aslinya.
function renderTicker({ commentary = [] }, t) {
  const W = 1200;
  const H = 52;
  const tab = 176;
  const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  const live = commentary.map((c) => `${formatDate(c.date).slice(0, 5)} — ${c.repo}: ${shorten(c.message, 56)}`);
  const items = [TICKER[0], ...live, ...TICKER.slice(1)];
  const text = items.join("  ●  ");
  const period = Math.ceil(textWidth(text, 15, 1.5, "sansBold") + 60);
  const copies = Math.ceil((W - tab) / period) + 2;
  const runs = items.map((item) => escapeXml(item)).join(`<tspan fill="${t.red}">  ●  </tspan>`);

  const lane = Array.from({ length: copies }, (_, i) =>
    `<text x="${tab + 24 + i * period}" y="32" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="1.5" fill="${t.ink}" xml:space="preserve">${runs}</text>`,
  ).join("\n      ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(items.join(" · "))}">
  <defs>
    <clipPath id="bar"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8"/></clipPath>
    <clipPath id="lane"><rect x="${tab}" y="0" width="${W - tab}" height="${H}"/></clipPath>
  </defs>
  <g clip-path="url(#bar)">
    <rect width="${W}" height="${H}" fill="${t.panel}"/>
    <g clip-path="url(#lane)">
      <g>
      ${lane}
        <animateTransform attributeName="transform" type="translate" from="0 0" to="${-period} 0" dur="${(period / 70).toFixed(1)}s" repeatCount="indefinite"/>
      </g>
    </g>
    <polygon points="0,0 ${tab},0 ${tab - 16},${H} 0,${H}" fill="${t.red}"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8" fill="none" stroke="${t.line}" stroke-width="1.5"/>
  <text x="${(tab - 8) / 2}" y="33" text-anchor="middle" font-family="${SANS}" font-size="16" font-weight="bold" font-style="italic" letter-spacing="2" fill="#FFFFFF">TRANSFER</text>
</svg>
`;
}

/* ----------------------------------------------------------------- tulis --- */

const data = await load();
const icons = await fetchIcons();
await mkdir(resolve(ROOT, "assets"), { recursive: true });

// SVG yang bukan XML sah tidak digambar browser sama sekali — yang muncul cuma
// teks alt-nya. Karena seluruh isi grafis di sini dirakit lewat template
// string, satu `&` yang lolos escape sudah cukup mematikan satu lembar penuh,
// jadi tiap berkas diperiksa sebelum ditulis.
function assertWellFormed(name, svg) {
  const loose = svg.match(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g);
  if (loose) {
    throw new Error(`${name}.svg: ${loose.length} ampersand belum di-escape`);
  }
  if (!svg.trimStart().startsWith("<svg") || !svg.trimEnd().endsWith("</svg>")) {
    throw new Error(`${name}.svg: bukan dokumen SVG utuh`);
  }
}

let written = 0;

async function emit(name, svg) {
  assertWellFormed(name, svg);
  await writeFile(resolve(ROOT, "assets", `${name}.svg`), svg, "utf8");
  written += 1;
}

// Proxy gambar GitHub menyimpan tiap URL dan menyajikannya kembali selama
// alamatnya persis sama. Tanpa penanda versi, memperbaiki sebuah lembar tidak
// pernah terlihat di halaman: yang tampil tetap salinan lama, kadang berhari-
// hari. Penandanya diturunkan dari isi berkas, jadi URL hanya berubah kalau
// gambarnya memang berubah.
async function stampReadme() {
  const dir = resolve(ROOT, "assets");
  const path = resolve(ROOT, "README.md");
  const before = await readFile(path, "utf8");
  let after = before;

  // Seluruh isi assets/ ikut distempel, bukan hanya yang dibangkitkan script
  // ini: berkas yang ditulis tangan terkena cache proxy yang sama persis.
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".svg"))) {
    const name = file.slice(0, -4);
    const digest = createHash("sha1")
      .update(await readFile(resolve(dir, file)))
      .digest("hex")
      .slice(0, 8);

    after = after.replace(
      new RegExp(`(assets/${name}\\.svg)(\\?v=[0-9a-f]+)?`, "g"),
      `$1?v=${digest}`,
    );
  }

  // Tautan kartu Pemain Terbaik Laga ikut berpindah ke repo yang terakhir
  // dimainkan; penanda komentar di README menunjukkan tautan mana yang dimaksud.
  if (data.recent[0]) {
    after = after.replace(/<a href="[^"]*"><!-- motm -->/, `<a href="${data.recent[0].url}"><!-- motm -->`);
  }
  if (data.signing) {
    after = after.replace(/<a href="[^"]*"><!-- signing -->/, `<a href="${data.signing.url}"><!-- signing -->`);
  }

  if (after !== before) {
    await writeFile(path, after, "utf8");
    console.log("README.md: penanda versi diperbarui");
  }
}

for (const [theme, t] of Object.entries(THEMES)) {
  await emit(`hero-${theme}`, renderHero(data, t));
  await emit(`stack-${theme}`, renderStack(icons, t));
  await emit(`stats-${theme}`, renderStats(data, t));
  await emit(`ticker-${theme}`, renderTicker(data, t));
  await emit(`transfer-${theme}`, renderTransfer(data, t));
  await emit(`profile-${theme}`, renderProfile(data, t));
  await emit(`scarf-${theme}`, renderScarf(t));
  await emit(`street-${theme}`, renderStreet(t));
  await emit(`trophies-${theme}`, renderTrophies(data, t));
  await emit(`heatmap-${theme}`, renderHeatmap(data, t));
  await emit(`fixtures-${theme}`, renderFixtures(data, t));
  await emit(`motm-${theme}`, renderMotm(data, t));
  await emit(`ticket-${theme}`, renderTicket(t));
  await emit(`var-${theme}`, renderVar(data, t));

  for (const section of SECTIONS) {
    await emit(`${section.file}-${theme}`, renderSection(section, t));
  }
  for (const project of PROJECTS) {
    await emit(`card-${project.rank}-${theme}`, renderCard(project, t));
  }
}

await stampReadme();

console.log(`${written} aset tertulis ke assets/`);
console.log(`skor ${data.repoCount} - 0 dari ${data.repoCount} repositori`);
console.log(`bahasa: ${data.languages.map((l) => `${l.name} ${l.share.toFixed(1)}%`).join(", ")}`);
