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
  const lastPush = owned
    .filter((repo) => repo.name !== USER)
    .map((repo) => repo.pushed_at)
    .sort()
    .at(-1);

  return {
    repoCount: owned.length,
    languages,
    avatar,
    languageCount: bytes.size,
    followers: profile.followers,
    debut: new Date(profile.created_at).getUTCFullYear(),
    lastPush,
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
    <pattern id="seats" x="0" y="196" width="${SEAT}" height="${SEAT}" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" rx="1" fill="#000000" fill-opacity="0.3"/>
    </pattern>
    <clipPath id="frame"><rect width="${W}" height="${H}" rx="14"/></clipPath>
    <clipPath id="photo"><rect x="${lower.x}" y="${lower.y}" width="126" height="126"/></clipPath>
    ${shadowDef(t)}
  </defs>

  <g clip-path="url(#frame)">
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    ${floodlight(560, t)}
    ${floodlight(824, t)}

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
    <text x="248" y="59" text-anchor="middle" font-family="${SANS}" font-size="20" font-weight="bold" fill="#111111">${escapeXml(score)}</text>
    <rect x="294" y="32" width="78" height="40" fill="${t.panel}"/>
    <text x="333" y="58" text-anchor="middle" font-family="${SANS}" font-size="17" font-weight="bold" letter-spacing="2" fill="${t.ink}">BUG</text>
    <rect x="372" y="32" width="80" height="40" fill="${t.panelAlt}"/>
    <text x="412" y="58" text-anchor="middle" font-family="${MONO}" font-size="15" fill="${t.inkSoft}">89:59</text>
    <rect x="40" y="72" width="412" height="24" fill="${t.panel}" fill-opacity="0.9"/>
    <text x="54" y="88" font-family="${MONO}" font-size="11" letter-spacing="2" fill="${t.inkSoft}">LAGA TERAKHIR &#183; ${formatDate(lastPush)}</text>
  </g>

  <g filter="url(#shadow)">
    <rect x="${W - 268}" y="32" width="228" height="40" rx="20" fill="${t.panel}" fill-opacity="0.92"/>
    <text x="${W - 154}" y="57" text-anchor="middle" font-family="${MONO}" font-size="13" letter-spacing="1" fill="${t.ink}">github.com/${escapeXml(USER)}</text>
  </g>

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
function jersey(x, y, t) {
  const body =
    "M98 24C122 40 178 40 202 24L262 48 298 118 250 140 236 112 236 292 64 292 64 112 50 140 2 118 38 48Z";
  return `<g transform="translate(${x} ${y})">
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

function renderProfile({ languages, debut }, t) {
  const W = 1200;
  const H = 400;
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
      const y = 62 + Math.floor(i / 2) * 68;
      return `  <text x="${x}" y="${y}" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">${label}</text>
  <text x="${x}" y="${y + 30}" font-family="${SANS}" font-size="22" font-weight="bold" fill="${t.ink}">${escapeXml(value)}</text>`;
    })
    .join("\n");

  const quote = wrapText(`“${PROFILE.quote}”`, 62)
    .slice(0, 2)
    .map((line, i) => `  <text x="498" y="${296 + i * 28}" font-family="${SANS}" font-size="19" font-style="italic" fill="${t.ink}">${escapeXml(line)}</text>`)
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
  ${jersey(60, 76, t)}

${grid}

  <rect x="470" y="262" width="694" height="104" rx="6" fill="${t.panelAlt}"/>
  <rect x="470" y="262" width="6" height="104" fill="${t.red}"/>
${quote}
  <text x="498" y="352" font-family="${MONO}" font-size="11" letter-spacing="3" fill="${t.inkSoft}">— KOMENTATOR SIARAN</text>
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
  const H = 330;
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
      return `  <ellipse cx="${cx}" cy="150" rx="90" ry="70" fill="url(#spot)"/>
  <g transform="translate(${cx - 40} 96)">
    <path d="M10 8C-6 8-6 34 14 38M70 8C86 8 86 34 66 38" fill="none" stroke="url(#gold)" stroke-width="5"/>
    <path d="M10 0H70V20C70 48 54 62 40 62 26 62 10 48 10 20Z" fill="url(#gold)"/>
    <rect x="36" y="62" width="8" height="16" fill="url(#gold)"/>
    <rect x="24" y="78" width="32" height="8" rx="2" fill="url(#gold)"/>
    <rect x="16" y="86" width="48" height="14" rx="2" fill="#222222"/>
  </g>
  <text x="${cx}" y="246" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="bold" font-style="italic" fill="${t.ink}">${escapeXml(trophy.value)}</text>
  <text x="${cx}" y="272" text-anchor="middle" font-family="${MONO}" font-size="12" letter-spacing="3" fill="${t.gold}">${trophy.label}</text>
  <text x="${cx}" y="294" text-anchor="middle" font-family="${SANS}" font-size="13" fill="${t.inkSoft}">${escapeXml(trophy.note)}</text>`;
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

${cups}
  <rect x="36" y="196" width="${W - 72}" height="10" rx="2" fill="${t.panelAlt}" stroke="${t.line}"/>
</svg>
`;
}

/* ---------------------------------------------------------- running text --- */

// Teks berjalan memakai animasi SVG bawaan, yang tetap jalan walau gambar
// dimuat lewat <img>. Salinannya ditaruh pada jarak tetap P lalu seluruh
// barisan digeser tepat sejauh P, jadi putarannya menyambung tanpa lompatan
// berapa pun lebar teks aslinya.
function renderTicker(t) {
  const W = 1200;
  const H = 52;
  const tab = 176;
  const text = TICKER.join("  ●  ");
  const period = Math.ceil(textWidth(text, 15, 1.5, "sansBold") + 60);
  const copies = Math.ceil((W - tab) / period) + 2;
  const runs = TICKER.map((item) => escapeXml(item)).join(`<tspan fill="${t.red}">  ●  </tspan>`);

  const lane = Array.from({ length: copies }, (_, i) =>
    `<text x="${tab + 24 + i * period}" y="32" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="1.5" fill="${t.ink}" xml:space="preserve">${runs}</text>`,
  ).join("\n      ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(TICKER.join(" · "))}">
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

  if (after !== before) {
    await writeFile(path, after, "utf8");
    console.log("README.md: penanda versi diperbarui");
  }
}

for (const [theme, t] of Object.entries(THEMES)) {
  await emit(`hero-${theme}`, renderHero(data, t));
  await emit(`stack-${theme}`, renderStack(icons, t));
  await emit(`stats-${theme}`, renderStats(data, t));
  await emit(`ticker-${theme}`, renderTicker(t));
  await emit(`profile-${theme}`, renderProfile(data, t));
  await emit(`scarf-${theme}`, renderScarf(t));
  await emit(`trophies-${theme}`, renderTrophies(data, t));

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
