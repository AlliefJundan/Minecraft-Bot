const path = require("path");
const mineflayer = require("mineflayer");
const { HOST, PORT, getAccount } = require("./config");
const { bots, botStatus, openWindows, waitingResponses } = require("./state");
const {isOutputPaused, updatePauseState, displayMessage} = require("./output");
const { sleep, getItemName } = require("./utils");

const RECONNECT_INTERVAL = 5000; // Jeda 5 detik
const RECONNECT_TIMEOUT = 120000; // Batas 2 menit

const reconnectStates = new Map();

// ==========================================
// RECONNECT MANAGER
// ==========================================

function clearReconnect(username) {
  const state = reconnectStates.get(username);

  if (!state) return;

  clearTimeout(state.retryTimer);
  clearTimeout(state.deadlineTimer);

  reconnectStates.delete(username);
}

function scheduleReconnect(username) {
  let state = reconnectStates.get(username);

  // Jika reconnect sudah dihentikan, jangan mencoba lagi
  if (state?.stopped) return;

  // Buat batas waktu hanya pada disconnect pertama
  if (!state) {
    state = {
      stopped: false,
      deadline: Date.now() + RECONNECT_TIMEOUT,
      retryTimer: null,
      deadlineTimer: null,
    };

    reconnectStates.set(username, state);

    console.log(`[${username}] Auto reconnect dimulai. Batas waktu 2 menit.`);

    // Timer batas maksimal reconnect
    state.deadlineTimer = setTimeout(() => {
      if (reconnectStates.get(username) !== state) return;

      state.stopped = true;

      clearTimeout(state.retryTimer);

      const bot = bots[username];

      if (bot && !botStatus[username]?.spawned) {
        // Tandai agar disconnect akibat timeout tidak memicu reconnect lagi
        bot._intentionalQuit = true;

        try {
          bot.quit();
        } catch (err) {
          console.log(
            `[${username}] Gagal menghentikan koneksi: ${err.message}`,
          );
        }

        if (bots[username] === bot) {
          bots[username] = null;
        }
      }

      if (botStatus[username]) {
        botStatus[username].spawned = false;
        botStatus[username].loggedIn = false;
        botStatus[username].loggingIn = false;
        botStatus[username].msa = null;
      }

      clearReconnect(username);

      console.log(
        `[${username}] Auto reconnect dihentikan. ` +
          `Bot gagal masuk dalam 2 menit.`,
      );
    }, RECONNECT_TIMEOUT);
  }

  if (state.retryTimer) return;

  // Jadwalkan percobaan berikutnya
  state.retryTimer = setTimeout(() => {
    state.retryTimer = null;

    if (reconnectStates.get(username) !== state) return;
    if (state.stopped) return;

    if (Date.now() >= state.deadline) return;

    // Jangan membuat bot baru jika bot lama masih ada
    if (bots[username]) return;

    console.log(`[${username}] Mencoba login kembali...`);

    try {
      createBot(username);
    } catch (err) {
      console.log(`[${username}] Gagal membuat koneksi: ${err.message}`);
    }
  }, RECONNECT_INTERVAL);
}

// ==========================================
// MENGAMBIL PESAN KETIKA BOT TER-KICK
// ==========================================
function shouldSkipReconnect(reason) {
  let message;

  if (typeof reason === "string") {
    message = reason;
  } else {
    message = JSON.stringify(reason);
  }

  return (
    /You are already online\.?/i.test(message) ||
    /You logged in from another location!?/i.test(message)
  );
}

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
    version: false,
    auth: account.auth,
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

      console.log(
        `[${username}] Login Microsoft diperlukan. Buka ${uri} lalu masukkan kode: ${code}`,
      );
    };
  }

  const bot = mineflayer.createBot(options);

  bots[username] = bot;

  botStatus[username] = {
    spawned: false,
    loggedIn: false,
    loggingIn: false,
    msa: null,
  };

  console.log(
    `[${username}] Menghubungkan ke server... (akun ${account.auth === "microsoft" ? "online/Microsoft" : "offline"})`,
  );

  // ==========================================
  // SPAWN
  // ==========================================

  bot.on("spawn", () => {
    const wasReconnecting = reconnectStates.has(username);
    const wasSpawned = botStatus[username]?.spawned;

    botStatus[username].spawned = true;
    botStatus[username].loggedIn = true;
    botStatus[username].loggingIn = false;
    botStatus[username].msa = null;

    clearReconnect(username);

    if (wasReconnecting) {
      console.log(`[${username}] Koneksi berhasil dipulihkan.`);
    } else if (!wasSpawned) {
      console.log(`[${username}] Berhasil terhubung ke server.`);
    }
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

        console.log(
          `Slot ${index + 1}: ${item.count}x ${displayName}||${item.name}`,
        );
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
  console.log(`[${username}] Kicked:`, reason);

  if (shouldSkipReconnect(reason)) {
    console.log(
      `[${username}] Akun sedang digunakan di lokasi lain. Auto reconnect dihentikan.`,
    );

    // Tandai disconnect sebagai disengaja
    bot._intentionalQuit = true;

    // Hentikan seluruh timer reconnect
    clearReconnect(username);
  }
});

  // ==========================================
  // ERROR
  // ==========================================

  bot.on("error", (err) => {
    console.log(`[${username}] Error: ${err.message}`);
  });

  // ==========================================
  // DISCONNECT
  // ==========================================

  bot.on("end", () => {
    console.log(`[${username}] Terputus dari server.`);

    // Abaikan event dari bot lama yang sudah digantikan
    if (bots[username] !== bot) return;

    const wasPaused = isOutputPaused();

    openWindows[username] = null;

    botStatus[username].spawned = false;
    botStatus[username].loggedIn = false;
    botStatus[username].loggingIn = false;
    botStatus[username].msa = null;

    bots[username] = null;

    updatePauseState(wasPaused);

    // Disconnect manual tidak memicu reconnect
    if (bot._intentionalQuit) {
      console.log(
        `[${username}] Disconnect disengaja. Auto reconnect tidak dijalankan.`,
      );

      return;
    }

    // Disconnect tidak disengaja
    console.log(`[${username}] Disconnect tidak disengaja.`);

    scheduleReconnect(username);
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
  const bot = bots[username];

  if (!bot) {
    console.log(`[${username}] Bot belum dibuat atau sudah terputus.`);
    return;
  }

  console.log(`[${username}] Memutuskan koneksi...`);

  // Tandai disconnect sebagai disengaja
  bot._intentionalQuit = true;

  // Hapus timer reconnect jika ada
  clearReconnect(username);

  bot.quit();

  console.log(`[${username}] Perintah disconnect dikirim.`);
}

module.exports = { createBot, sendChat, exitBot };
