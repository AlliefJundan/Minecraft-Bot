const {
  PASSWORD,
  ONLINE_SEND_LOGIN,
  LOGIN_CONCURRENCY,
  LOGIN_STAGGER_MS,
  LOGIN_DELAY_MS,
  MOVE_DELAY_MS,
  ISLAND_DELAY_MS,
  usernames,
  getAccount,
} = require("./config");
const { bots, botStatus } = require("./state");
const { sleep, reserveStart } = require("./utils");
const { createBot } = require("./bot");
const reconnect = require("./reconnect");

let loginAllRunning = false;

// ==========================================
// MENUNGGU BOT SPAWN
// ==========================================

function waitForSpawn(bot, username, timeoutMs = 60000) {
  if (bot.player && botStatus[username].spawned) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Timeout menunggu spawn."));
    }, timeoutMs);

    function onSpawn() {
      cleanup();
      resolve();
    }

    function onEnd() {
      cleanup();
      reject(new Error("Bot terputus sebelum spawn."));
    }

    function cleanup() {
      clearTimeout(timeout);

      bot.removeListener("spawn", onSpawn);
      bot.removeListener("end", onEnd);
    }

    bot.once("spawn", onSpawn);
    bot.once("end", onEnd);

    if (bot.player && botStatus[username].spawned) {
      cleanup();
      resolve();
    }
  });
}

// ==========================================
// LOGIN BOT
// ==========================================

async function loginBot(username) {
  // Pengguna menginginkan bot ini online -> aktifkan pemantauan auto reconnect
  reconnect.markWanted(username);

  let bot = bots[username];

  if (!bot) {
    // Beri jarak antar-awal koneksi (login massal dan reconnect berbagi jarak yang sama)
    await reserveStart(LOGIN_STAGGER_MS);

    bot = createBot(username);
  }

  const status = botStatus[username];

  if (status.loggingIn) {
    console.log(`[${username}] Sedang diproses.`);
    return false;
  }

  if (status.loggedIn) {
    console.log(`[${username}] Sudah selesai login.`);
    return true;
  }

  status.loggingIn = true;

  const startedAt = Date.now();

  try {
    const account = getAccount(username);

    // Login Microsoft pertama kali butuh waktu untuk memasukkan kode di browser
    await waitForSpawn(bot, username, account.auth === "microsoft" ? 300000 : 60000);

    if (account.auth === "offline" || ONLINE_SEND_LOGIN) {
      console.log(`[${username}] Mengirim login...`);

      bot.chat(`/login ${PASSWORD}`);

      await sleep(LOGIN_DELAY_MS);
    } else {
      console.log(`[${username}] Akun online, melewati /login.`);

      await sleep(Math.min(2000, LOGIN_DELAY_MS));
    }

    console.log(`[${username}] Menuju Tycoon...`);

    bot.chat("/move tycoon");

    await sleep(MOVE_DELAY_MS);

    console.log(`[${username}] Membuka Island...`);

    bot.chat("/is");

    await sleep(ISLAND_DELAY_MS);

    status.loggedIn = true;

    console.log(
      `[${username}] Selesai login dan masuk Island! (total ${((Date.now() - startedAt) / 1000).toFixed(1)} dtk sejak mulai konek)`,
    );

    reconnect.markStable(username);

    return true;
  } catch (err) {
    console.log(`[${username}] Login gagal: ${err.message}`);
    return false;
  } finally {
    status.loggingIn = false;
  }
}

// ==========================================
// LOGIN SEMUA BOT
// Beberapa bot diproses bersamaan (LOGIN_CONCURRENCY); koneksi baru dimulai
// berjarak LOGIN_STAGGER_SECONDS agar tidak dianggap spam oleh server.
// ==========================================

async function loginAll() {
  if (loginAllRunning) {
    console.log("Proses login semua bot sedang berjalan.");
    return;
  }

  loginAllRunning = true;

  const startedAt = Date.now();

  try {
    console.log("\n=== MEMULAI LOGIN SEMUA BOT ===");
    console.log(
      `(maksimal ${LOGIN_CONCURRENCY} bot sekaligus, jeda ${LOGIN_STAGGER_MS / 1000} detik antar-koneksi)\n`,
    );

    const queue = [...usernames];
    const results = {};

    async function worker() {
      while (queue.length) {
        const username = queue.shift();

        console.log(`--- Memproses ${username} ---`);

        const success = await loginBot(username);

        results[username] = success;

        console.log(`[${username}] ${success ? "Berhasil login!" : "Gagal login."}`);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(LOGIN_CONCURRENCY, queue.length) }, worker),
    );

    const ok = Object.values(results).filter(Boolean).length;

    console.log(
      `\n=== SEMUA AKUN SELESAI DIPROSES (${ok}/${usernames.length} berhasil, ${((Date.now() - startedAt) / 1000).toFixed(0)} detik) ===\n`,
    );
  } finally {
    loginAllRunning = false;
  }
}

function isLoginAllRunning() {
  return loginAllRunning;
}

module.exports = { loginBot, loginAll, isLoginAllRunning };
