const HOST = process.env.MC_HOST;
const PORT = Number(process.env.MC_PORT);
const PASSWORD = process.env.MC_PASSWORD;

// Akun online (Microsoft) biasanya tidak perlu /login karena server sudah
// mengenali akun premium. Isi ONLINE_SEND_LOGIN=1 bila server tetap memintanya.
const ONLINE_SEND_LOGIN = process.env.ONLINE_SEND_LOGIN === "1";

// ==========================================
// FORMAT BOT_USERNAMES
//
//   NamaBot                         -> akun offline
//   NamaBot:offline                 -> akun offline (eksplisit)
//   email@contoh.com:microsoft      -> akun online (Microsoft), nama di perintah = bagian sebelum @
//   Alias=email@contoh.com:microsoft -> akun online dengan nama perintah "Alias"
//   Alias=NamaBot                   -> akun offline dengan nama perintah "Alias"
//
// Dipisahkan koma. "online" diterima sebagai sinonim "microsoft".
// ==========================================

const NAME_RE = /^[^\s,=:@]{1,32}$/;

function parseAccounts(raw) {
  const entries = String(raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!entries.length) throw new Error("BOT_USERNAMES kosong.");

  const accounts = [];
  const seen = new Set();

  for (const entry of entries) {
    let alias = null;
    let spec = entry;

    const eq = entry.indexOf("=");

    if (eq > 0) {
      alias = entry.slice(0, eq).trim();
      spec = entry.slice(eq + 1).trim();
    }

    let username = spec;
    let auth = "offline";

    const m = spec.match(/^(.*):(offline|microsoft|online)$/i);

    if (m) {
      username = m[1].trim();
      auth = m[2].toLowerCase() === "offline" ? "offline" : "microsoft";
    }

    if (auth === "offline") {
      if (!NAME_RE.test(username)) {
        throw new Error(`Username offline "${username}" tidak valid (tanpa spasi, koma, =, :, @).`);
      }
    } else if (!/^[^\s,=:]+@[^\s,=:]+$/.test(username)) {
      throw new Error(`Akun Microsoft harus berupa email, contoh: Nama=email@contoh.com:microsoft (bukan "${username}").`);
    }

    if (!alias) {
      alias = auth === "offline"
        ? username
        : username.split("@")[0].replace(/[^A-Za-z0-9_]/g, "_").slice(0, 16);
    }

    if (!NAME_RE.test(alias)) {
      throw new Error(`Nama bot "${alias}" tidak valid (tanpa spasi, koma, =, :, @).`);
    }

    const key = alias.toLowerCase();

    if (seen.has(key)) throw new Error(`Nama bot "${alias}" dipakai dua kali.`);

    seen.add(key);
    accounts.push({ name: alias, username, auth });
  }

  return accounts;
}

const accounts = parseAccounts(process.env.BOT_USERNAMES);

// Nama bot yang dipakai di semua perintah (alias)
const usernames = accounts.map((a) => a.name);

function getAccount(name) {
  return accounts.find((a) => a.name === name);
}

// ==========================================
// PENGATURAN KECEPATAN & KESTABILAN (semua opsional)
// ==========================================

function envNumber(name, fallback, { min = 0, max = Infinity } = {}) {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === "") return fallback;

  const value = Number(raw);

  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

// Versi Minecraft tetap (mis. 1.20.4). Kosong = deteksi otomatis (sedikit lebih lambat).
const MC_VERSION = (process.env.MC_VERSION || "").trim() || false;

// Jarak pandang bot. "tiny" (2 chunk) jauh lebih ringan untuk HP; bot AFK tidak butuh peta luas.
// Pilihan: tiny, short, normal, far, atau angka.
const rawView = (process.env.VIEW_DISTANCE || "tiny").trim().toLowerCase();
const VIEW_DISTANCE = /^\d+$/.test(rawView)
  ? Number(rawView)
  : ["tiny", "short", "normal", "far"].includes(rawView)
    ? rawView
    : "tiny";

// Perangkat lambat bisa terlambat membalas ping server sehingga dikira timeout.
const CHECK_TIMEOUT_MS = envNumber("CHECK_TIMEOUT_SECONDS", 60, { min: 10, max: 600 }) * 1000;

// login all: berapa bot diproses bersamaan, dan jeda antar-mulai koneksi
// (beberapa server menolak koneksi beruntun dari IP yang sama dalam ~4 detik).
const LOGIN_CONCURRENCY = Math.floor(envNumber("LOGIN_CONCURRENCY", 3, { min: 1, max: 10 }));
const LOGIN_STAGGER_MS = envNumber("LOGIN_STAGGER_SECONDS", 4, { min: 0, max: 60 }) * 1000;

// Jeda tiap langkah login (detik)
const LOGIN_DELAY_MS = envNumber("LOGIN_DELAY_SECONDS", 5, { min: 0, max: 60 }) * 1000;
const MOVE_DELAY_MS = envNumber("MOVE_DELAY_SECONDS", 6, { min: 0, max: 60 }) * 1000;
const ISLAND_DELAY_MS = envNumber("ISLAND_DELAY_SECONDS", 2, { min: 0, max: 60 }) * 1000;

// Auto reconnect
const AUTO_RECONNECT = process.env.AUTO_RECONNECT !== "0";
const RECONNECT_GIVE_UP_MINUTES = envNumber("RECONNECT_GIVE_UP_MINUTES", 10, { min: 0, max: 1440 }); // 0 = tanpa batas
const RECONNECT_BASE_DELAY_MS = envNumber("RECONNECT_BASE_DELAY_SECONDS", 5, { min: 1, max: 300 }) * 1000;
const RECONNECT_MAX_DELAY_MS = envNumber("RECONNECT_MAX_DELAY_SECONDS", 60, { min: 1, max: 3600 }) * 1000;
const RECONNECT_STABLE_MS = envNumber("RECONNECT_STABLE_SECONDS", 60, { min: 1, max: 3600 }) * 1000;

module.exports = {
  HOST,
  PORT,
  PASSWORD,
  ONLINE_SEND_LOGIN,
  MC_VERSION,
  VIEW_DISTANCE,
  CHECK_TIMEOUT_MS,
  LOGIN_CONCURRENCY,
  LOGIN_STAGGER_MS,
  LOGIN_DELAY_MS,
  MOVE_DELAY_MS,
  ISLAND_DELAY_MS,
  AUTO_RECONNECT,
  RECONNECT_GIVE_UP_MINUTES,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  RECONNECT_STABLE_MS,
  accounts,
  usernames,
  getAccount,
  parseAccounts,
};
