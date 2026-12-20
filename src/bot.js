const path = require("path");
const mineflayer = require("mineflayer");
const { HOST, PORT, MC_VERSION, VIEW_DISTANCE, CHECK_TIMEOUT_MS, getAccount } = require("./config");
const reconnect = require("./reconnect");
const { bots, botStatus, openWindows, waitingResponses } = require("./state");
const { isOutputPaused, updatePauseState, displayMessage } = require("./output");
const { sleep, getItemName } = require("./utils");

// ==========================================
// MEMBUAT BOT
// ==========================================

function createBot(username) {
  if (bots[username]) {
    console.log(`[${username}] Bot sudah pernah dibuat.`);
    return bots[username];
  }

  const account = getAccount(username);

  const options = {
    host: HOST,
    port: PORT,
    username: account.username,
    version: MC_VERSION || false,
    auth: account.auth,
    // Lebih ringan untuk HP/perangkat lambat: memuat chunk jauh lebih sedikit
    viewDistance: VIEW_DISTANCE,
    // Perangkat lambat bisa terlambat membalas ping server
    checkTimeoutInterval: CHECK_TIMEOUT_MS,
  };

  if (account.auth === "microsoft") {
    // Token login disimpan per akun agar login Microsoft cukup sekali
    options.profilesFolder = path.resolve(process.cwd(), ".auth", username);

    options.onMsaCode = (data) => {
      const code = data.user_code;
      const uri = data.verification_uri || "https://www.microsoft.com/link";

      if (botStatus[username]) {
        botStatus[username].msa = {
          code,
          uri,
          expiresAt: Date.now() + (Number(data.expires_in) || 900) * 1000,
        };
      }

      console.log(`[${username}] Login Microsoft diperlukan. Buka ${uri} lalu masukkan kode: ${code}`);
    };
  }

  const bot = mineflayer.createBot(options);

  bots[username] = bot;

  botStatus[username] = {
    spawned: false,
    loggedIn: false,
    loggingIn: false,
    msa: null,
    startedAt: Date.now(),
  };

  console.log(
    `[${username}] Menghubungkan ke server... (akun ${account.auth === "microsoft" ? "online/Microsoft" : "offline"})`,
  );

  // Diagnosa kecepatan: DEBUG_TIMING=1 mencetak waktu tiap tahap koneksi
  if (process.env.DEBUG_TIMING === "1") {
    const t0 = Date.now();
    const mark = (label) => console.log(`[${username}] [timing] ${label} @ ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);
    const c = bot._client;

    if (c) {
      c.once("connect", () => mark("TCP tersambung"));
      c.once("session", () => mark("auth Microsoft selesai"));
      c.once("login", () => mark("login diterima (join game)"));
      c.once("position", () => mark("posisi dari server"));
      c.once("compress", () => mark("kompresi aktif"));
      c.once("keep_alive", () => mark("keep_alive pertama"));
    }

    bot.once("login", () => mark("event login (versi " + bot.version + ")"));
    bot.once("chunkColumnLoad", () => mark("chunk pertama dimuat"));
    bot.once("spawn", () => mark("spawn"));
    bot.on("messagestr", (m) => { if (/queue|antri|position|wait|tunggu/i.test(m)) mark("pesan server: " + m.slice(0, 80)); });
  }

  // ==========================================
  // SPAWN
  // ==========================================

  bot.on("spawn", () => {
    const first = !botStatus[username].spawned;
    const took = ((Date.now() - botStatus[username].startedAt) / 1000).toFixed(1);

    // Waktu hanya dicetak untuk spawn pertama (bukan respawn setelah mati)
    console.log(
      first
        ? `[${username}] Berhasil spawn! (${took} dtk, versi ${bot.version})`
        : `[${username}] Berhasil spawn!`,
    );

    botStatus[username].spawned = true;
    botStatus[username].msa = null;
  });

  // ==========================================
  // MEMBACA CHAT DAN PESAN SERVER
  // ==========================================

  bot.on("message", (message, position) => {
    const text = message.toString();

    if (!text.trim()) return;

    if (position === "game_info") return;

    if (/❤\s*\d+\s*\/\s*\d+/.test(text) && /✎\s*\d+\s*\/\s*\d+/.test(text)) {
      return;
    }

    // Hanya tampilkan respons setelah bot mengirim chat
    if (waitingResponses[username]) {
      displayMessage(`[${username}] ${text}`);
    }
  });

  // Action Bar tidak ditampilkan
  bot.on("actionBar", () => {});

  // ==========================================
  // MENU GUI
  // ==========================================

  bot.on("windowOpen", (window) => {
    const wasPaused = isOutputPaused();

    openWindows[username] = window;

    updatePauseState(wasPaused);

    console.log("");
    console.log("========================================");
    console.log(`[${username}] MENU TERBUKA`);
    console.log(`Judul: ${window.title}`);
    console.log("========================================");

    window.slots.forEach((item, index) => {
      if (item) {
        const displayName = getItemName(item);

        console.log(`Slot ${index + 1}: ${item.count}x ${displayName}||${item.name}`);
      }
    });

    console.log("========================================");
    console.log(`Gunakan: click ${username} NOMOR_SLOT`);
    console.log("========================================");
  });

  bot.on("windowClose", (window) => {
    const wasPaused = isOutputPaused();

    if (openWindows[username] === window) {
      openWindows[username] = null;
    }

    console.log(`[${username}] Menu ditutup.`);

    updatePauseState(wasPaused);
  });

  // ==========================================
  // KICK
  // ==========================================

  bot.on("kicked", (reason) => {
    reconnect.noteKick(username, reason);

    const why = require("./utils").chatToText(reason);

    console.log(`[${username}] Kicked: ${why || "(server tidak memberi alasan teks)"}`);

    if (!why) console.log(`[${username}] Data kick mentah:`, require("util").inspect(reason, { depth: 8, breakLength: 120 }));
  });

  // ==========================================
  // ERROR
  // ==========================================

  bot.on("error", (err) => {
    reconnect.noteError(username, err);

    console.log(`[${username}] Error: ${err.message}`);
  });

  // ==========================================
  // DISCONNECT
  // ==========================================

  bot.on("end", () => {
    console.log(`[${username}] Terputus dari server.`);

    const wasPaused = isOutputPaused();

    openWindows[username] = null;

    botStatus[username].spawned = false;
    botStatus[username].loggedIn = false;
    botStatus[username].loggingIn = false;
    botStatus[username].msa = null;

    const current = bots[username] === bot;

    if (current) {
      bots[username] = null;
    }

    updatePauseState(wasPaused);

    // Terputus tanpa diperintah -> coba sambung ulang (abaikan bot lama yang sudah diganti)
    if (current) reconnect.onBotEnded(username);
  });

  return bot;
}

async function sendChat(username, message) {
  const bot = bots[username];

  if (!bot || !bot.player) {
    console.log(`[${username}] Bot belum online.`);
    return;
  }

  waitingResponses[username] = true;

  bot.chat(message);

  console.log(`[${username}] Mengirim: ${message}`);

  // Tunggu 5 detik untuk respons server
  await sleep(300);

  waitingResponses[username] = false;
}

// ==========================================
// EXIT BOT
// ==========================================

function exitBot(username) {
  // Diputus sengaja: batalkan auto reconnect
  reconnect.stop(username);

  const bot = bots[username];

  if (!bot) {
    console.log(`[${username}] Bot belum dibuat atau sudah terputus.`);
    return;
  }

  console.log(`[${username}] Memutuskan koneksi...`);

  bot.quit();

  console.log(`[${username}] Perintah disconnect dikirim.`);
}

module.exports = { createBot, sendChat, exitBot };
