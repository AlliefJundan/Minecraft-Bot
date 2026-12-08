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

module.exports = {
  HOST,
  PORT,
  PASSWORD,
  ONLINE_SEND_LOGIN,
  accounts,
  usernames,
  getAccount,
  parseAccounts,
};
