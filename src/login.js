const { PASSWORD, ONLINE_SEND_LOGIN, usernames, getAccount } = require("./config");
const { bots, botStatus } = require("./state");
const { sleep } = require("./utils");
const { createBot } = require("./bot");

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
  let bot = bots[username];

  if (!bot) {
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

  try {
    const account = getAccount(username);

    // Login Microsoft pertama kali butuh waktu untuk memasukkan kode di browser
    await waitForSpawn(bot, username, account.auth === "microsoft" ? 300000 : 60000);

    if (account.auth === "offline" || ONLINE_SEND_LOGIN) {
      console.log(`[${username}] Mengirim login...`);

      bot.chat(`/login ${PASSWORD}`);

      await sleep(5000);
    } else {
      console.log(`[${username}] Akun online, melewati /login.`);

      await sleep(2000);
    }

    console.log(`[${username}] Menuju Tycoon...`);

    bot.chat("/move tycoon");

    await sleep(6000);

    console.log(`[${username}] Membuka Island...`);

    bot.chat("/is");

    await sleep(2000);

    status.loggedIn = true;

    console.log(`[${username}] Selesai login dan masuk Island!`);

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
// ==========================================

async function loginAll() {
  if (loginAllRunning) {
    console.log("Proses login semua bot sedang berjalan.");
    return;
  }

  loginAllRunning = true;

  try {
    console.log("\n=== MEMULAI LOGIN SEMUA BOT ===\n");

    for (let i = 0; i < usernames.length; i++) {
      const username = usernames[i];

      console.log(`\n--- Memproses ${username} ---`);

      const success = await loginBot(username);

      if (success) {
        console.log(`[${username}] Berhasil login!`);
      } else {
        console.log(`[${username}] Gagal login.`);
      }

      if (i < usernames.length - 1) {
        console.log("Menunggu 3 detik sebelum akun berikutnya...");
        await sleep(3000);
      }
    }

    console.log("\n=== SEMUA AKUN SELESAI DIPROSES ===\n");
  } finally {
    loginAllRunning = false;
  }
}

function isLoginAllRunning() {
  return loginAllRunning;
}

module.exports = { loginBot, loginAll, isLoginAllRunning };
