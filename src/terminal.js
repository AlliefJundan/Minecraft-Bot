const readline = require("readline");
const { usernames } = require("./config");
const { bots, botStatus, openWindows } = require("./state");
const { sleep, getUsername, getItemName } = require("./utils");
const { exitBot } = require("./bot");
const { loginBot, loginAll } = require("./login");
const { showInventory, dropItem } = require("./inventory");
const { fixGens, clickMenu } = require("./menu");
const { handleItemInfo } = require("./item-info");
const {
  startChatInput,
  handleChatInput,
  isChatInputActive,
} = require("./chat-input");
const { showHelp } = require("./help");

function startTerminal() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  showHelp();

  // ==========================================
  // COMMAND HANDLER
  // ==========================================

  let commandQueue = Promise.resolve();

  rl.on("line", (input) => {
    // Jika sedang mengisi chat, prioritaskan input tersebut
    if (isChatInputActive()) {
      handleChatInput(input);
      return;
    }

    commandQueue = commandQueue
      .then(async () => {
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

            bot.chat(match[2]);

            console.log(`[${username}] Mengirim: ${match[2]}`);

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
            console.log("Gunakan: click AlliefFirdaus 14");
            return;
          }

          await clickMenu(username, slotNumber);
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
      })
      .catch((err) => {
        console.log("Command error:", err.message);
      });
  });
}

module.exports = { startTerminal };
