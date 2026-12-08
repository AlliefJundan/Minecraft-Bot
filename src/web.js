// ==========================================
// ANTARMUKA WEB
// - Tanpa dependency tambahan (http bawaan Node + Server-Sent Events)
// - Hanya menerima koneksi dari komputer ini (127.0.0.1)
// - Memakai fungsi yang sama dengan terminal, jadi perilakunya identik
// ==========================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const util = require("util");
const crypto = require("crypto");

const {
  usernames,
  HOST,
  PORT,
  getAccount,
  parseAccounts,
} = require("./config");
const { bots, botStatus, openWindows } = require("./state");
const { getItemName } = require("./utils");
const { runCommand } = require("./terminal");
const {
  MAX_PAUSED_MESSAGES,
  getPausedCount,
  isChatPaused,
  isOutputPaused,
} = require("./output");
const {
  getChatStage,
  handleChatInput,
  isChatInputActive,
  cancelChatInput,
} = require("./chat-input");
const { isLoginAllRunning } = require("./login");
const { readItemData, toText, stringify } = require("./item-info");

const PUBLIC_DIR = path.resolve(__dirname, "..", "public");
const MAX_LOG_LINES = 1000;
const MAX_BODY = 16 * 1024;

// ------------------------------------------
// MODE JARAK JAUH
// WEB_TOKEN    : bila diisi, semua /api/* wajib memakai token (Bearer)
// WEB_ORIGINS  : daftar alamat UI yang boleh mengakses API (mis. https://user.github.io)
// WEB_ALLOW_CONFIG=1 : izinkan ubah .env dari jarak jauh (default dimatikan)
// ------------------------------------------
const WEB_TOKEN = process.env.WEB_TOKEN || "";
const ALLOW_CONFIG = process.env.WEB_ALLOW_CONFIG === "1";
const ALLOWED_ORIGINS = (process.env.WEB_ORIGINS || "")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
  .filter(Boolean);

const MAX_AUTH_FAILURES = 10;
const AUTH_WINDOW_MS = 60 * 1000;
const authFailures = new Map(); // ip -> { count, since }

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ==========================================
// LOG: tangkap semua console.log untuk dikirim ke browser
// ==========================================

const logBuffer = [];
const sseClients = new Set();
let nextLogId = 1;

function pushLog(text) {
  const entry = { id: nextLogId++, t: Date.now(), text };

  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_LINES) logBuffer.shift();

  const payload = `id: ${entry.id}\ndata: ${JSON.stringify(entry)}\n\n`;

  for (const res of sseClients) res.write(payload);
}

function captureConsole() {
  const original = console.log.bind(console);

  console.log = (...args) => {
    original(...args);

    try {
      pushLog(util.format(...args));
    } catch {
      // jangan sampai gagal mengirim log mengganggu bot
    }
  };
}

// ==========================================
// STATE
// ==========================================

function describeBot(username) {
  const bot = bots[username];
  const status = botStatus[username];

  let kind = "none";
  let label = "Belum dibuat";

  if (bot && bot.player) {
    if (status?.loggingIn) {
      kind = "logging";
      label = "Sedang login";
    } else if (status?.loggedIn) {
      kind = "ready";
      label = "Selesai login";
    } else {
      kind = "online";
      label = "Online, belum login";
    }
  } else if (bot) {
    kind = "wait";
    label = "Menghubungkan / Offline";
  }

  const msa =
    status?.msa && status.msa.expiresAt > Date.now()
      ? { code: status.msa.code, uri: status.msa.uri }
      : null;

  return {
    name: username,
    auth: getAccount(username)?.auth || "offline",
    msa,
    kind,
    label,
    exists: Boolean(bot),
    online: Boolean(bot && bot.player),
    spawned: Boolean(status?.spawned),
    loggedIn: Boolean(status?.loggedIn),
    loggingIn: Boolean(status?.loggingIn),
    window: windowInfo(username),
  };
}

function containerSize(window) {
  return Number.isInteger(window.inventoryStart)
    ? window.inventoryStart
    : window.slots.length;
}

function windowTitle(window) {
  try {
    return toText(window.title) || "(tanpa judul)";
  } catch {
    return String(window.title);
  }
}

function windowInfo(username) {
  const window = openWindows[username];

  if (!window) return null;

  const size = containerSize(window);

  return {
    title: windowTitle(window),
    size,
    cols: size % 9 === 0 ? 9 : Math.min(size, 9),
  };
}

function getState() {
  const menuBots = usernames.filter((name) => openWindows[name]);

  return {
    server: { host: HOST, port: PORT },
    remote: Boolean(WEB_TOKEN),
    bots: usernames.map(describeBot),
    paused: isOutputPaused(),
    pause: { chat: isChatPaused(), menus: menuBots },
    pausedCount: getPausedCount(),
    maxPaused: MAX_PAUSED_MESSAGES,
    chatStage: getChatStage(),
    loginAllRunning: isLoginAllRunning(),
  };
}

function requireOnlineBot(name) {
  const username = usernames.find(
    (u) => u.toLowerCase() === String(name || "").toLowerCase(),
  );

  if (!username) throw new HttpError(404, "Nama bot tidak ditemukan.");

  const bot = bots[username];

  if (!bot || !bot.player)
    throw new HttpError(409, `[${username}] Bot belum online.`);

  return { username, bot };
}

function itemRow(item, slot) {
  return {
    slot,
    count: item.count,
    displayName: getItemName(item),
    name: item.name,
  };
}

function getInventory(name) {
  const { username, bot } = requireOnlineBot(name);

  return {
    username,
    hasWindow: Boolean(bot.currentWindow),
    items: bot.inventory.items().map((item) => itemRow(item, item.slot)),
  };
}

function getMenu(name) {
  const { username } = requireOnlineBot(name);
  const window = openWindows[username];

  if (!window) return { username, open: false };

  const info = windowInfo(username);

  // Nomor slot menu dimulai dari 1, sama seperti perintah click
  const slots = [];

  for (let i = 0; i < info.size; i++) {
    const item = window.slots[i];
    slots.push(item ? itemRow(item, i + 1) : null);
  }

  return { username, open: true, ...info, slots };
}

function getItemInfo(name, query, fromMenu) {
  const { username, bot } = requireOnlineBot(name);
  const window = openWindows[username];

  const q = String(query || "")
    .trim()
    .replace(/^"|"$/g, "")
    .toLowerCase();

  if (!q) throw new HttpError(400, "Isi nomor slot atau nama item.");

  if (fromMenu && !window)
    throw new HttpError(409, `[${username}] Tidak ada menu yang terbuka.`);

  const entries = fromMenu
    ? window.slots.map((item, i) => ({ item, slot: i + 1 }))
    : bot.inventory.items().map((item) => ({ item, slot: item.slot }));

  const isNumber = /^\d+$/.test(q);

  const matches = entries.filter(({ item, slot }) => {
    if (!item) return false;
    if (isNumber) return slot === Number(q);

    return (
      item.name.toLowerCase() === q ||
      getItemName(item).toLowerCase().includes(q)
    );
  });

  if (!matches.length)
    throw new HttpError(404, `[${username}] Item tidak ditemukan.`);

  return {
    username,
    items: matches.slice(0, 20).map(({ item, slot }) => ({
      ...itemRow(item, slot),
      lore: readItemData(item).lore,
      raw: stringify({
        components: item.components,
        removedComponents: item.removedComponents,
        nbt: item.nbt,
      }).slice(0, 50000),
    })),
  };
}

// ==========================================
// KONFIGURASI (.env)
// ==========================================

const ENV_FILE = () => path.resolve(process.cwd(), ".env");

function quoteEnv(value) {
  if (/^[^\s#'"`\\]+$/.test(value)) return value;
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes("`")) return `\`${value}\``;

  throw new HttpError(
    400,
    "Password tidak boleh memuat tanda kutip ganda, tunggal, dan backtick sekaligus.",
  );
}

function getConfig() {
  return {
    host: HOST || "",
    port: PORT || 25565,
    usernames,
    accounts: usernames.map((name) => ({
      name,
      auth: getAccount(name)?.auth || "offline",
    })),
    accountsRaw: process.env.BOT_USERNAMES || "",
    passwordSet: Boolean(process.env.MC_PASSWORD),
    envExists: fs.existsSync(ENV_FILE()),
    editable: !WEB_TOKEN || ALLOW_CONFIG,
  };
}

function saveConfig(body) {
  if (WEB_TOKEN && !ALLOW_CONFIG) {
    throw new HttpError(
      403,
      "Mengubah konfigurasi dari jarak jauh dinonaktifkan (set WEB_ALLOW_CONFIG=1 untuk mengizinkan).",
    );
  }

  const updates = {};

  if (typeof body.host === "string") {
    const host = body.host.trim();

    if (!host || /\s/.test(host))
      throw new HttpError(400, "MC_HOST tidak valid.");

    updates.MC_HOST = host;
  }

  if (body.port !== undefined) {
    const port = Number(body.port);

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new HttpError(400, "MC_PORT harus angka 1-65535.");
    }

    updates.MC_PORT = String(port);
  }

  if (Array.isArray(body.usernames)) {
    const names = body.usernames.map((n) => String(n).trim()).filter(Boolean);

    if (!names.length) throw new HttpError(400, "Minimal satu username bot.");

    try {
      parseAccounts(names.join(","));
    } catch (err) {
      throw new HttpError(400, err.message);
    }

    updates.BOT_USERNAMES = names.join(",");
  }

  // Password kosong = tidak diubah
  if (typeof body.password === "string" && body.password !== "") {
    if (/[\r\n]/.test(body.password))
      throw new HttpError(400, "Password tidak boleh berisi baris baru.");

    updates.MC_PASSWORD = quoteEnv(body.password);
  }

  if (!Object.keys(updates).length)
    throw new HttpError(400, "Tidak ada perubahan.");

  let lines = [];

  try {
    lines = fs.readFileSync(ENV_FILE(), "utf8").split(/\r?\n/);
  } catch {
    // .env belum ada, dibuat baru
  }

  const written = new Set();

  lines = lines.map((line) => {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);

    if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      written.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }

    return line;
  });

  while (lines.length && lines[lines.length - 1] === "") lines.pop();

  for (const key of Object.keys(updates)) {
    if (!written.has(key)) lines.push(`${key}=${updates[key]}`);
  }

  fs.writeFileSync(ENV_FILE(), lines.join("\n") + "\n", { mode: 0o600 });

  console.log(
    "[WEB] Konfigurasi .env disimpan. Restart aplikasi agar berlaku.",
  );

  return { ok: true, restartRequired: true };
}

// ==========================================
// HTTP
// ==========================================

function sendJson(res, status, data) {
  const body = JSON.stringify(data);

  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;

      if (size > MAX_BODY) {
        reject(new HttpError(413, "Permintaan terlalu besar."));
        req.destroy();
        return;
      }

      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        resolve(
          chunks.length
            ? JSON.parse(Buffer.concat(chunks).toString("utf8"))
            : {},
        );
      } catch {
        reject(new HttpError(400, "JSON tidak valid."));
      }
    });

    req.on("error", reject);
  });
}

function clientKey(req) {
  const fwd = String(
    req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || "",
  )
    .split(",")[0]
    .trim();

  return fwd || req.socket.remoteAddress || "?";
}

// Cegah halaman web lain (DNS rebinding / CSRF) memakai API ini.
// Tanpa WEB_TOKEN: hanya localhost. Dengan WEB_TOKEN: Host bebas (lewat tunnel),
// tetapi Origin harus sama dengan server ini atau ada di WEB_ORIGINS.
function checkOrigin(req, port) {
  const host = String(req.headers.host || "").toLowerCase();
  const origin = String(req.headers.origin || "")
    .toLowerCase()
    .replace(/\/+$/, "");

  if (!WEB_TOKEN) {
    if (
      !new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${port}$`).test(host)
    ) {
      throw new HttpError(403, "Host tidak diizinkan.");
    }

    if (origin && origin !== `http://${host}`)
      throw new HttpError(403, "Origin tidak diizinkan.");

    return;
  }

  if (
    origin &&
    origin.replace(/^https?:\/\//, "") !== host &&
    !ALLOWED_ORIGINS.includes(origin)
  ) {
    throw new HttpError(403, "Origin tidak diizinkan.");
  }
}

function applyCors(req, res) {
  const origin = String(req.headers.origin || "")
    .toLowerCase()
    .replace(/\/+$/, "");

  if (WEB_TOKEN && origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, Last-Event-ID, ngrok-skip-browser-warning",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Max-Age", "600");
    res.setHeader("Vary", "Origin");
  }
}

function sha(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function authorize(req) {
  if (!WEB_TOKEN) return;

  const now = Date.now();

  // Batas per alamat klien dan batas global (header alamat klien bisa dipalsukan)
  const buckets = [
    [clientKey(req), MAX_AUTH_FAILURES],
    ["*", MAX_AUTH_FAILURES * 5],
  ];

  for (const [key, limit] of buckets) {
    const rec = authFailures.get(key);

    if (rec && now - rec.since > AUTH_WINDOW_MS) authFailures.delete(key);

    if ((authFailures.get(key)?.count || 0) >= limit) {
      throw new HttpError(
        429,
        "Terlalu banyak percobaan gagal. Coba lagi sebentar.",
      );
    }
  }

  const m = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  const valid = m && crypto.timingSafeEqual(sha(m[1].trim()), sha(WEB_TOKEN));

  if (!valid) {
    for (const [key] of buckets) {
      const cur = authFailures.get(key);

      authFailures.set(key, {
        count: (cur?.count || 0) + 1,
        since: cur?.since || now,
      });
    }

    throw new HttpError(401, "Token salah atau belum diisi.");
  }

  authFailures.delete(buckets[0][0]);
}

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const file = path.resolve(PUBLIC_DIR, rel);

  if (!file.startsWith(PUBLIC_DIR + path.sep))
    throw new HttpError(403, "Dilarang.");

  let data;

  try {
    data = fs.readFileSync(file);
  } catch {
    throw new HttpError(404, "Tidak ditemukan.");
  }

  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  res.end(data);
}

function handleEvents(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const lastId = Number(req.headers["last-event-id"]) || 0;

  for (const entry of logBuffer) {
    if (entry.id > lastId)
      res.write(`id: ${entry.id}\ndata: ${JSON.stringify(entry)}\n\n`);
  }

  res.write(": terhubung\n\n");
  sseClients.add(res);

  const ping = setInterval(() => res.write(": ping\n\n"), 25000);

  req.on("close", () => {
    clearInterval(ping);
    sseClients.delete(res);
  });
}

async function route(req, res, port) {
  const url = new URL(req.url, "http://localhost");
  const { pathname, searchParams } = url;
  const method = req.method;

  checkOrigin(req, port);
  applyCors(req, res);

  if (method === "OPTIONS") {
    applyCors(req, res);
    res.writeHead(204);
    return res.end();
  }

  if (!pathname.startsWith("/api/")) {
    if (method !== "GET") throw new HttpError(405, "Metode tidak didukung.");
    return serveStatic(req, res, pathname);
  }

  authorize(req);

  if (method === "GET" && pathname === "/api/events")
    return handleEvents(req, res);

  if (method === "GET" && pathname === "/api/state")
    return sendJson(res, 200, getState());

  if (method === "GET" && pathname === "/api/inventory") {
    return sendJson(res, 200, getInventory(searchParams.get("bot")));
  }

  if (method === "GET" && pathname === "/api/menu") {
    return sendJson(res, 200, getMenu(searchParams.get("bot")));
  }

  if (method === "GET" && pathname === "/api/item") {
    return sendJson(
      res,
      200,
      getItemInfo(
        searchParams.get("bot"),
        searchParams.get("q"),
        searchParams.get("menu") === "1",
      ),
    );
  }

  if (method === "GET" && pathname === "/api/config")
    return sendJson(res, 200, getConfig());

  if (method === "POST" && pathname === "/api/config") {
    return sendJson(res, 200, saveConfig(await readBody(req)));
  }

  if (method === "POST" && pathname === "/api/chat/cancel") {
    return sendJson(res, 200, { ok: true, cancelled: cancelChatInput() });
  }

  if (method === "POST" && pathname === "/api/command") {
    const body = await readBody(req);
    const command = String(body.command ?? "")
      .replace(/[\r\n]+/g, " ")
      .trim();

    if (!command) throw new HttpError(400, "Perintah kosong.");
    if (command.length > 1000)
      throw new HttpError(400, "Perintah terlalu panjang.");

    if (body.chatInput) {
      if (!isChatInputActive())
        throw new HttpError(409, "Mode chat tidak aktif.");

      await handleChatInput(command);
    } else {
      // Perintah biasa membatalkan mode chat yang tertinggal, supaya tidak terjebak
      if (isChatInputActive()) cancelChatInput();

      runCommand(command, { detached: true });
    }

    return sendJson(res, 200, { ok: true });
  }

  throw new HttpError(404, "Endpoint tidak ditemukan.");
}

function startWeb() {
  const port = Number(process.env.PORT ?? process.env.WEB_PORT ?? 3000);

  // WEB_PORT=0 mematikan antarmuka web
  if (!port) return null;

  if (process.env.PORT && !WEB_TOKEN) {
    console.log("[WEB] WEB_TOKEN wajib diisi saat PORT disetel (deployment publik).");
    return null;
  }

  if (WEB_TOKEN && WEB_TOKEN.length < 16) {
    console.log(
      "[WEB] WEB_TOKEN minimal 16 karakter. Antarmuka web dinonaktifkan.",
    );
    return null;
  }

  captureConsole();

  const server = http.createServer((req, res) => {
    route(req, res, port).catch((err) => {
      const status = err instanceof HttpError ? err.status : 500;

      if (!(err instanceof HttpError)) console.log("[WEB] Error:", err.message);
      if (res.headersSent) return res.end();

      sendJson(res, status, { ok: false, error: err.message });
    });
  });

  server.on("error", (err) => {
    console.log(
      err.code === "EADDRINUSE"
        ? `[WEB] Port ${port} sudah dipakai. Ubah PORT atau WEB_PORT.`
        : `[WEB] Gagal menjalankan server: ${err.message}`,
    );
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`[WEB] Antarmuka web: http://localhost:${port}`);

    if (WEB_TOKEN) {
      console.log(
        `[WEB] Mode jarak jauh aktif (token wajib). Origin UI yang diizinkan: ${ALLOWED_ORIGINS.join(", ") || "(hanya dari server ini)"}`,
      );
    }
  });

  return server;
}

module.exports = { startWeb };
