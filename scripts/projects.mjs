// Isi kartu project. Dipisah dari kode gambar supaya teksnya bisa disunting
// tanpa menyentuh logika render.

export const PROJECTS = [
  {
    rank: "01",
    title: "Sales Prediction ML",
    url: "https://github.com/SonnyRilman/Fullstack-Technical-Test",
    description:
      "Sistem prediksi penjualan yang mengklasifikasikan produk laris atau tidak laris. Frontend React berbicara ke backend FastAPI lewat REST, diamankan JWT Bearer Auth.",
    stack: "REACT · TYPESCRIPT · FASTAPI · JWT",
  },
  {
    rank: "02",
    title: "GI-GUARD",
    url: "https://github.com/SonnyRilman/GI-GUARD",
    description:
      "Sistem audit dan monitoring aset lini produksi dengan autentikasi biometrik — pengenalan wajah lewat face-api.js dan dukungan Passkeys (WebAuthn).",
    stack: "TYPESCRIPT · WEBAUTHN · FACE-API.JS",
  },
  {
    rank: "03",
    title: "TransJogja Navigator",
    url: "https://github.com/SonnyRilman/TransJogja",
    description:
      "Mencari rute bus terpendek di jaringan Trans Jogja menggunakan algoritma Dijkstra, dibungkus antarmuka Streamlit yang bisa langsung dicoba.",
    stack: "PYTHON · STREAMLIT · DIJKSTRA",
  },
  {
    rank: "04",
    title: "SRWK — Wisata Kapuas",
    url: "https://github.com/SonnyRilman/sisrek_frontend",
    description:
      "Platform rekomendasi destinasi wisata Kabupaten Kapuas, Kalimantan Tengah, memakai hybrid filtering — gabungan content-based dan collaborative filtering.",
    stack: "JAVASCRIPT · REACT · HYBRID FILTERING",
  },
];

// Stack disusun sebagai susunan pemain 4-3-3. `slug` mengikuti nama berkas di
// paket simple-icons; lambangnya diambil saat build lalu digambar dengan warna
// tinta, bukan warna merek, supaya menyatu dengan grafisnya.
// Nomor 7 sengaja tidak dipakai: itu nomor punggung pemiliknya.
export const FORMATION = "4-3-3";

export const LINEUP = [
  { number: 1, name: "MySQL", slug: "mysql", position: "GK" },
  { number: 2, name: ".NET", slug: "dotnet", position: "DEF" },
  { number: 5, name: "Laravel", slug: "laravel", position: "DEF" },
  { number: 4, name: "PHP", slug: "php", position: "DEF" },
  { number: 3, name: "Node.js", slug: "nodedotjs", position: "DEF" },
  { number: 6, name: "FastAPI", slug: "fastapi", position: "MID" },
  { number: 8, name: "Python", slug: "python", position: "MID" },
  { number: 10, name: "TypeScript", slug: "typescript", position: "MID" },
  { number: 11, name: "JavaScript", slug: "javascript", position: "FWD" },
  { number: 9, name: "React", slug: "react", position: "FWD" },
  { number: 17, name: "Next.js", slug: "nextdotjs", position: "FWD" },
];

export const BENCH = [
  { number: 12, name: "Git", slug: "git" },
  { number: 14, name: "Vite", slug: "vite" },
  { number: 18, name: "Postman", slug: "postman" },
  { number: 20, name: "Streamlit", slug: "streamlit" },
];

export const SECTIONS = [
  { file: "sec-01", number: "01", title: "PROFIL PEMAIN", subtitle: "tentang" },
  { file: "sec-02", number: "02", title: "SUSUNAN PEMAIN", subtitle: "stack" },
  { file: "sec-03", number: "03", title: "HASIL PERTANDINGAN", subtitle: "project pilihan" },
  { file: "sec-04", number: "04", title: "STATISTIK LAGA", subtitle: "aktivitas" },
  { file: "sec-05", number: "05", title: "LEMARI TROFI", subtitle: "pencapaian" },
];

export const PROFILE = {
  name: "Sonny Rilman",
  shirtName: "RILMAN",
  position: "Fullstack Developer",
  origin: "Indonesia",
  quote: "Dan Rilman menuntaskannya dengan deploy di menit-menit akhir — seisi stadion berdiri!",
};

export const TICKER = [
  "GLORY GLORY, CODE UNITED",
  "BURSA TRANSFER: SONNY RILMAN TERBUKA UNTUK KOLABORASI",
  "LARAVEL",
  "REACT",
  "TYPESCRIPT",
  "FASTAPI",
  "HUBUNGI LEWAT LINKEDIN",
];
