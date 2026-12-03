// Perkakas bersama untuk semua aset bergaya grafis siaran pertandingan:
// palet, tipografi, lapangan, dan penaksir lebar teks.

export const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";
export const MONO = "ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Consolas, monospace";

// Merah dan emas tetap sama di kedua tema — itu identitasnya. Yang berganti
// panel, tinta, dan jersey: mode gelap memakai kit kandang merah untuk siaran
// malam, mode terang memakai kit tandang putih untuk siaran sore yang tetap
// terbaca di latar terang GitHub.
export const THEMES = {
  dark: {
    panel: "#14161C",
    panelAlt: "#1C1F27",
    line: "#2B303A",
    ink: "#F4F4F5",
    inkSoft: "#9CA3AF",
    red: "#DA291C",
    redDeep: "#9E1B12",
    gold: "#FBE122",
    onRed: "#FFFFFF",
    skyTop: "#04060C",
    skyBottom: "#16203A",
    glow: "0.95",
    standTop: "#3A0B07",
    standBottom: "#7A150E",
    crowd: "#000000",
    pitchA: "#1F5E2A",
    pitchB: "#236B30",
    pitchLine: "#FFFFFF",
    shade: "#000000",
    shadeOpacity: "0.55",
    rain: "#FFFFFF",
    rainOpacity: "0.22",
    seatLetter: "#F4F1EA",
    kitName: "KIT KANDANG",
    kitBody: "#DA291C",
    kitTrim: "#FFFFFF",
    kitInk: "#FFFFFF",
    kitEdge: "#7A140E",
    kitShorts: "#FFFFFF",
    kitSocks: "#111111",
  },
  light: {
    panel: "#FFFFFF",
    panelAlt: "#F3F4F6",
    line: "#DCDFE4",
    ink: "#111318",
    inkSoft: "#5B616B",
    red: "#DA291C",
    redDeep: "#A51D13",
    gold: "#B88A00",
    onRed: "#FFFFFF",
    skyTop: "#7FA9D6",
    skyBottom: "#DCE8F3",
    glow: "0.35",
    standTop: "#6E140D",
    standBottom: "#B4231A",
    crowd: "#2A0603",
    pitchA: "#3C8F45",
    pitchB: "#45A04F",
    pitchLine: "#FFFFFF",
    shade: "#1B2330",
    shadeOpacity: "0.18",
    rain: "#3E5672",
    rainOpacity: "0.3",
    seatLetter: "#FFFFFF",
    kitName: "KIT TANDANG",
    kitBody: "#FAFAFA",
    kitTrim: "#DA291C",
    kitInk: "#DA291C",
    kitEdge: "#C9CDD3",
    kitShorts: "#111111",
    kitSocks: "#FAFAFA",
  },
};

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mulberry32(seed) {
  return function random() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shadowDef(t) {
  return `<filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="${t.shade}" flood-opacity="${t.shadeOpacity}"/>
    </filter>`;
}

// Lapangan dilihat dari atas, dipakai di papan susunan pemain. Garis-garisnya
// mengikuti proporsi lapangan sungguhan (105 × 68) supaya tidak terlihat aneh
// walau digambar kecil.
export function pitch({ x, y, w, h }, t) {
  const sx = w / 105;
  const sy = h / 68;
  const stripes = Array.from({ length: 10 }, (_, i) => {
    const sw = w / 10;
    return `<rect x="${(x + i * sw).toFixed(1)}" y="${y}" width="${sw.toFixed(1)}" height="${h}" fill="${i % 2 ? t.pitchA : t.pitchB}"/>`;
  }).join("\n    ");

  const box = (bx, bw, bh) =>
    `<rect x="${(bx).toFixed(1)}" y="${(y + (h - bh * sy) / 2).toFixed(1)}" width="${(bw * sx).toFixed(1)}" height="${(bh * sy).toFixed(1)}"/>`;

  return `<g>
    ${stripes}
    <g fill="none" stroke="${t.pitchLine}" stroke-opacity="0.7" stroke-width="2">
      <rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${h - 12}"/>
      <line x1="${x + w / 2}" y1="${y + 6}" x2="${x + w / 2}" y2="${y + h - 6}"/>
      <circle cx="${x + w / 2}" cy="${y + h / 2}" r="${(9.15 * sx).toFixed(1)}"/>
      ${box(x + 6, 16.5, 40.3)}
      ${box(x + w - 6 - 16.5 * sx, 16.5, 40.3)}
      ${box(x + 6, 5.5, 18.3)}
      ${box(x + w - 6 - 5.5 * sx, 5.5, 18.3)}
    </g>
    <circle cx="${x + w / 2}" cy="${y + h / 2}" r="3" fill="${t.pitchLine}" fill-opacity="0.8"/>
  </g>`;
}

// Penaksir lebar teks. Kasar, tapi cukup: SVG tidak bisa mengukur teks sendiri,
// sedangkan tata letaknya butuh tahu di mana sebuah judul berakhir.
// Angka untuk huruf kapital tebal sengaja dilebihkan.
const RATIO = { sans: 0.52, sansBold: 0.72, mono: 0.6 };

export function textWidth(text, fontSize, letterSpacing = 0, face = "sans") {
  return text.length * (fontSize * RATIO[face] + letterSpacing);
}

export function wrapText(text, maxChars) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && `${line} ${word}`.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function api(path, user) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": `${user}-profile` };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status} untuk ${path}`);
  return res.json();
}
