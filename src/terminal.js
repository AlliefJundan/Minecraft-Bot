const readline = require("readline");
const { usernames } = require("./config");
const { bots, botStatus, openWindows } = require("./state");
const { sleep, getUsername, getItemName } = require("./utils");
const { exitBot, sendChat } = require("./bot");
const { loginBot, loginAll } = require("./login");
const { showInventory, dropItem } = require("./inventory");
const { fixGens, clickMenu, closeMenu, openMarket } = require("./menu");
const { handleItemInfo } = require("./item-info");
const {
  startChatInput,
  handleChatInput,
  isChatInputActive,
} = require("./chat-input");
const { showHelp } = require("./help");
const reconnect = require("./reconnect");

// ==========================================
// EKSEKUSI SATU PERINTAH
// ==========================================

async function execute(input) {
  const trimmed = input.trim();

  if (!trimmed) return;

  const args = trimmed.split(/\s+/);

  const command = args[0].toLowerCase();
  const target = args[1];

  // ==========================================
  // CHAT MODE
  // ==========================================

  if (command === "/chat" || command === "chat") {
    // Mendukung /chat langsung dengan nama dan pesan
    const match = trimmed.match(/^\/?chat\s+(\S+)\s+"([\s\S]*)"\s*$/i);

    if (match) {
      const username = getUsername(match[1]);

      if (!username) {
        console.log("Nama bot tidak ditemukan.");
        return;
      }

      const bot = bots[username];

      if (!bot || !bot.player) {
        console.log(`[${username}] Bot belum online.`);
        return;
      }

      await sendChat(username, match[2]);

      return;
    }

    startChatInput();
    return;
  }

  // ==========================================
  // LOGIN ALL
  // ==========================================

  if (command === "login" && target?.toLowerCase() === "all") {
    await loginAll();
  }

  // ==========================================
  // LOGIN SATU BOT
  // ==========================================
  else if (command === "login") {
    const username = getUsername(target);

    if (!username) {
      console.log("Gunakan: login Llief / login all");
      return;
    }

    const success = await loginBot(username);

    if (success) {
      console.log(`[${username}] Siap digunakan.`);
    }
  }

  // ==========================================
  // IS CHAT
  // ==========================================
  else if (command === "is-chat") {
    const selectedBots = target
      ? [getUsername(target)].filter(Boolean)
      : usernames;

    if (target && selectedBots.length === 0) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    for (const username of selectedBots) {
      const bot = bots[username];

      if (bot && bot.player && botStatus[username]?.loggedIn) {
        bot.chat("/is chat");

        console.log(`[${username}] Mengirim /is chat`);
      } else {
        console.log(`[${username}] Belum siap.`);
      }
    }
  }

  // ==========================================
  // PERINTAH /is
  // ==========================================
  else if (command === "is") {
    const selectedBots = target
      ? [getUsername(target)].filter(Boolean)
      : usernames;

    if (target && selectedBots.length === 0) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    for (const username of selectedBots) {
      const bot = bots[username];

      if (bot && bot.player && botStatus[username]?.loggedIn) {
        bot.chat("/is");

        console.log(`[${username}] Mengirim /is`);
      } else {
        console.log(`[${username}] Belum siap.`);
      }
    }
  }

  else if (command === "close") {
    const username = getUsername(args[1]);

    if (!username) {
      console.log("Gunakan: close [nama_bot]");
      return;
    }

    await closeMenu(username);
    return;
  }

  // ==========================================
  // FIX GENS
  // ==========================================
  else if (command === "fixgens") {
    const selectedBots = target
      ? [getUsername(target)].filter(Boolean)
      : usernames;

    if (!selectedBots.length) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    for (const username of selectedBots) {
      await fixGens(bots[username], username);
    }
  }

  // ==========================================
  // CLICK MENU
  // ==========================================
  else if (command === "click") {
    const username = getUsername(target);
    const slotNumber = Number(args[2]);

    if (!username) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    if (!Number.isInteger(slotNumber) || slotNumber < 1) {
      console.log("Gunakan: click botName 14 [keep|close]");
      return;
    }

    // keep = menu tetap terbuka, close = tutup setelah klik, kosong = otomatis
    // (menu market tetap terbuka, menu lain ditutup)
    const flag = (args[3] || "").toLowerCase();
    let mode = "auto";

    if (flag === "keep" || flag === "tetap") mode = "keep";
    else if (flag === "close" || flag === "tutup") mode = "close";
    else if (flag) {
      console.log("Opsi tidak dikenal. Gunakan: click botName 14 [keep|close]");
      return;
    }

    await clickMenu(username, slotNumber, mode);
  }

  // ==========================================
  // MARKET
  // ==========================================
  else if (command === "market") {
    const selectedBots = target
      ? [getUsername(target)].filter(Boolean)
      : usernames;

    if (!selectedBots.length) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    for (const username of selectedBots) {
      await openMarket(bots[username], username);
    }
  }

  // ==========================================
  // INVENTORY
  // ==========================================
  else if (command === "inventory" || command === "inv") {
    const selectedBots = target
      ? [getUsername(target)].filter(Boolean)
      : usernames;

    if (target && selectedBots.length === 0) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    for (const username of selectedBots) {
      showInventory(username);
    }
  }

  // ==========================================
  // DROP ITEM
  // ==========================================
  else if (command === "drop") {
    const match = trimmed.match(
      /^drop\s+(\S+)\s+"?([^"]+?)"?(?:\s+(\d+))?$/i,
    );

    if (!match) {
      console.log("Gunakan: drop BotName grass_block 32");
      return;
    }

    const username = getUsername(match[1]);
    const itemName = match[2].trim();
    const amount = match[3] ? Number(match[3]) : null;

    if (!username) {
      console.log("Nama bot tidak ditemukan.");
      return;
    }

    await dropItem(username, itemName, amount);
  }

  // ==========================================
  // STATUS
  // ==========================================
  else if (command === "status") {
    for (const username of usernames) {
      const bot = bots[username];
      const status = botStatus[username];

      let state = "Belum dibuat";

      if (bot && bot.player) {
        if (status.loggingIn) {
          state = "Sedang login";
        } else if (status.loggedIn) {
          state = "Selesai login";
        } else {
          state = "Online, belum login";
        }
      } else if (bot) {
        state = "Menghubungkan / Offline";
      }

      console.log(`${username}: ${state}`);
    }
  }

  // ==========================================
  // EXIT
  // ==========================================
  else if (command === "exit") {
    if (target && target.toLowerCase() !== "all") {
      const username = getUsername(target);

      if (!username) {
        console.log("Nama bot tidak ditemukan.");
        return;
      }

      exitBot(username);
    } else {
      console.log("Memutuskan semua bot...");

      for (const username of usernames) {
        exitBot(username);
        await sleep(1000);
      }

      console.log("Semua bot sudah diperintahkan disconnect.");
    }
  }

  // ==========================================
  // AUTO RECONNECT
  //   reconnect              -> tampilkan status
  //   reconnect stop [bot]   -> batalkan reconnect (koneksi yang masih hidup tidak diputus)
  // ==========================================
  else if (command === "reconnect") {
    const sub = (args[1] || "").toLowerCase();

    if (sub === "stop") {
      const name = args[2];
      const targets = name && name.toLowerCase() !== "all" ? [getUsername(name)].filter(Boolean) : usernames;

      if (name && name.toLowerCase() !== "all" && !targets.length) {
        console.log("Nama bot tidak ditemukan.");
        return;
      }

      for (const username of targets) {
        reconnect.stop(username, "dibatalkan pengguna");
        console.log(`[${username}] Auto reconnect dibatalkan.`);
      }
    } else if (!sub) {
      reconnect.printStatus();
    } else {
      console.log("Gunakan: reconnect | reconnect stop [botName]");
    }
  }

  // ==========================================
  // INFO ITEM
  // ==========================================
  else if (command === "info") {
    handleItemInfo(args, { bots, openWindows, getUsername, getItemName });
  }

  // ==========================================
  // COMMAND TIDAK DIKENAL
  // ==========================================
  else {
    console.log(`Perintah "${command}" tidak diketahui.`);
  }
}

// ==========================================
// COMMAND HANDLER
// ==========================================

let commandQueue = Promise.resolve();

function reportError(err) {
  console.log("Command error:", err.message);
}

// Dipakai terminal dan antarmuka web.
// detached: true -> perintah login tidak menahan antrean perintah lain.
function runCommand(input, { detached = false } = {}) {
  // Jika sedang mengisi chat, prioritaskan input tersebut
  if (isChatInputActive()) {
    return Promise.resolve(handleChatInput(input)).catch(reportError);
  }

  if (detached && /^login(\s|$)/i.test(input.trim())) {
    return execute(input).catch(reportError);
  }

  commandQueue = commandQueue.then(() => execute(input)).catch(reportError);

  return commandQueue;
}

function startTerminal() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  showHelp();

  rl.on("line", (input) => {
    runCommand(input);
  });
}

module.exports = { startTerminal, runCommand };
